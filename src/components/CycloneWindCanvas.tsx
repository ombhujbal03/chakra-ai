import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Coordinates } from '../types/cyclone';

interface CycloneWindCanvasProps {
  map: L.Map | null;
  center: Coordinates;
  hemisphere: 'NH' | 'SH';
  maxWindKt: number;
  visible: boolean;
}

interface WindParticle {
  r: number; // current radial distance from center in pixels
  theta: number; // angle in radians
  speedMultiplier: number;
  trail: { x: number; y: number }[]; // trail history points
  life: number;
  maxLife: number;
}

export const CycloneWindCanvas: React.FC<CycloneWindCanvasProps> = ({
  map,
  center,
  hemisphere,
  maxWindKt,
  visible
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameIdRef = useRef<number | null>(null);
  const particlesRef = useRef<WindParticle[]>([]);
  const centerPointRef = useRef<{ x: number; y: number } | null>(null);
  const currentMaxRadiusRef = useRef<number>(200);

  useEffect(() => {
    if (!visible || !map) {
      if (animFrameIdRef.current) {
        cancelAnimationFrame(animFrameIdRef.current);
        animFrameIdRef.current = null;
      }
      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        }
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const getClosestWrappedLng = (): number => {
      try {
        const mapCenterLng = map.getCenter().lng;
        const shift = Math.round((mapCenterLng - center.lng) / 360) * 360;
        return center.lng + shift;
      } catch {
        return center.lng;
      }
    };

    // Compute physical geographic radius (~280 km gale circulation) in screen pixels at current zoom level
    const getGeographicRadiusPx = (): number => {
      try {
        const wrappedLng = getClosestWrappedLng();
        const latRad = (center.lat * Math.PI) / 180;
        const kmPerDegreeLng = Math.max(20, 111.32 * Math.cos(latRad));
        const deltaLng = 280 / kmPerDegreeLng; // 280 km physical radius in degrees
        const cp = map.latLngToContainerPoint([center.lat, wrappedLng]);
        const ep = map.latLngToContainerPoint([center.lat, wrappedLng + deltaLng]);
        const px = Math.hypot(ep.x - cp.x, ep.y - cp.y);
        return Math.max(24, Math.min(550, px));
      } catch {
        return 180;
      }
    };

    // Synchronize canvas size with map container
    const updateCanvasSize = () => {
      const container = map.getContainer();
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;

      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      try {
        const pt = map.latLngToContainerPoint([center.lat, getClosestWrappedLng()]);
        centerPointRef.current = { x: pt.x, y: pt.y };
      } catch {
        centerPointRef.current = { x: rect.width / 2, y: rect.height / 2 };
      }

      currentMaxRadiusRef.current = getGeographicRadiusPx();
    };

    updateCanvasSize();

    // Recompute screen center and adapt radius when map pans or zooms
    const onMapChange = () => {
      try {
        const pt = map.latLngToContainerPoint([center.lat, getClosestWrappedLng()]);
        centerPointRef.current = { x: pt.x, y: pt.y };
      } catch {
        // Fallback
      }

      const newMaxRadius = getGeographicRadiusPx();
      const oldMaxRadius = currentMaxRadiusRef.current;
      if (oldMaxRadius > 0 && Math.abs(newMaxRadius - oldMaxRadius) > 2) {
        const zoomRatio = newMaxRadius / oldMaxRadius;
        // Rescale particles so they shrink/expand seamlessly with the map
        particlesRef.current.forEach((p) => {
          p.r *= zoomRatio;
          p.trail = [];
        });
        currentMaxRadiusRef.current = newMaxRadius;
      }
    };

    map.on('move', onMapChange);
    map.on('zoom', onMapChange);
    map.on('resize', updateCanvasSize);

    // Total particle count
    const PARTICLE_COUNT = 520;

    const createParticle = (rMaxPx: number): WindParticle => {
      const rMinPx = Math.max(4, rMaxPx * 0.08);
      const r = rMinPx + Math.pow(Math.random(), 0.72) * (rMaxPx - rMinPx);
      const theta = Math.random() * Math.PI * 2;
      const maxLife = 70 + Math.floor(Math.random() * 60);

      const cp = centerPointRef.current || { x: canvas.width / 2, y: canvas.height / 2 };
      const startX = cp.x + r * Math.cos(theta);
      const startY = cp.y + r * Math.sin(theta);

      return {
        r,
        theta,
        speedMultiplier: 0.85 + Math.random() * 0.35,
        trail: [{ x: startX, y: startY }],
        life: Math.floor(Math.random() * maxLife),
        maxLife
      };
    };

    // Initialize particles matching current geographic radius
    const initialRadiusPx = currentMaxRadiusRef.current;
    particlesRef.current = Array.from({ length: PARTICLE_COUNT }, () => createParticle(initialRadiusPx));

    // Coriolis rotation multiplier:
    // Northern Hemisphere (NH): Counter-clockwise (decreasing angle in screen coords where +y is down)
    // Southern Hemisphere (SH): Clockwise (increasing angle in screen coords)
    const coriolisMultiplier = hemisphere === 'SH' ? 1 : -1;

    const render = () => {
      if (!ctx || !canvas) return;

      const container = map.getContainer();
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const cp = centerPointRef.current;

      if (!cp) {
        animFrameIdRef.current = requestAnimationFrame(render);
        return;
      }

      ctx.clearRect(0, 0, rect.width, rect.height);

      const rMax = currentMaxRadiusRef.current;
      const rMin = Math.max(4, rMax * 0.08); // eye calm zone
      const rEyewall = Math.max(8, rMax * 0.22); // eyewall max wind band
      const rGale = Math.max(16, rMax * 0.48); // gale force radius

      // Scale visual parameters proportionally to zoom level
      // Normalized to reference zoom where rMax = 180px
      const scaleFactor = Math.max(0.2, Math.min(2.2, rMax / 180));
      const baseSpeed = Math.max(1.0, Math.min(4.5, (maxWindKt / 100) * 3.2 * scaleFactor));
      const baseLineWidth = Math.max(0.8, Math.min(2.6, 2.0 * Math.sqrt(scaleFactor)));
      const maxTrailLen = Math.max(3, Math.min(8, Math.round(6 * Math.sqrt(scaleFactor))));

      const particles = particlesRef.current;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        // Rankine / Holland vortex speed curve:
        // Inside eye core (r < rMin): calm
        // Eyewall ring (rMin <= r <= rEyewall): maximum velocity
        // Outer circulation (r > rEyewall): velocity decays with (rEyewall / r)^0.52
        let vTangential: number;
        if (p.r < rMin) {
          vTangential = baseSpeed * 0.3 * (p.r / rMin);
        } else if (p.r <= rEyewall) {
          vTangential = baseSpeed * 1.4 * p.speedMultiplier;
        } else {
          vTangential = baseSpeed * Math.pow(rEyewall / p.r, 0.52) * p.speedMultiplier;
        }

        // Angular velocity omega = v / r
        const omega = (vTangential / Math.max(p.r, 4)) * 1.35;
        p.theta += coriolisMultiplier * omega;

        // Inward spiral drift (~16% radial convergence)
        const vRadial = Math.max(0.25 * scaleFactor, vTangential * 0.16);
        p.r -= vRadial;
        p.life -= 1;

        // Current head screen coordinates
        const headX = cp.x + p.r * Math.cos(p.theta);
        const headY = cp.y + p.r * Math.sin(p.theta);

        // Respawn if life expired, reached eye core, or beyond gale boundary
        if (
          p.life <= 0 ||
          p.r < rMin ||
          p.r > rMax * 1.15 ||
          headX < -50 ||
          headX > rect.width + 50 ||
          headY < -50 ||
          headY > rect.height + 50
        ) {
          particles[i] = createParticle(rMax);
          continue;
        }

        // Maintain trail
        p.trail.push({ x: headX, y: headY });
        if (p.trail.length > maxTrailLen) {
          p.trail.shift();
        }

        // Render flowing wind streamline
        if (p.trail.length >= 2) {
          let strokeColor: string;
          let headColor: string;
          let width = baseLineWidth;

          if (p.r < rEyewall) {
            // Core Eyewall: Violent Hurricane Wind (Crimson)
            strokeColor = 'rgba(220, 38, 38, 0.88)';
            headColor = '#ef4444';
            width = baseLineWidth * 1.3;
          } else if (p.r < rGale) {
            // Inner Core Gale (Vivid Amber)
            strokeColor = 'rgba(217, 119, 6, 0.85)';
            headColor = '#f59e0b';
            width = baseLineWidth * 1.1;
          } else {
            // Outer Circulation (Deep Ocean Blue)
            strokeColor = 'rgba(2, 132, 199, 0.78)';
            headColor = '#0284c7';
            width = baseLineWidth * 0.9;
          }

          ctx.beginPath();
          ctx.moveTo(p.trail[0].x, p.trail[0].y);
          for (let t = 1; t < p.trail.length; t++) {
            ctx.lineTo(p.trail[t].x, p.trail[t].y);
          }
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = Math.max(0.8, width);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();

          // Particle head dot (scales with zoom so it never appears like a giant ball)
          if (scaleFactor > 0.4) {
            ctx.beginPath();
            ctx.arc(headX, headY, Math.max(0.7, width * 0.7), 0, Math.PI * 2);
            ctx.fillStyle = headColor;
            ctx.fill();
          }
        }
      }

      animFrameIdRef.current = requestAnimationFrame(render);
    };

    animFrameIdRef.current = requestAnimationFrame(render);

    return () => {
      if (animFrameIdRef.current) {
        cancelAnimationFrame(animFrameIdRef.current);
        animFrameIdRef.current = null;
      }
      map.off('move', onMapChange);
      map.off('zoom', onMapChange);
      map.off('resize', updateCanvasSize);
    };
  }, [visible, map, center.lat, center.lng, hemisphere, maxWindKt]);

  if (!visible) return null;

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 pointer-events-none z-[450]"
      style={{ width: '100%', height: '100%' }}
    />
  );
};
