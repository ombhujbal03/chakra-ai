import L from 'leaflet';

export const CLOUD_PANE_NAME = 'geostationaryCloudPane';
export const CLOUD_IR_PANE_NAME = 'cloudTopIrPane';
export const RAIN_PANE_NAME = 'precipitationRadarPane';

const TRANSPARENT_TILE_DATA_URL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const SINGLE_WORLD_BOUNDS: L.LatLngBoundsExpression = [
  [-85, -180],
  [85, 180]
];

interface RainViewerMapsResponse {
  host?: string;
  radar?: {
    past?: { path: string; time: number }[];
  };
  satellite?: {
    infrared?: { path: string; time: number }[];
  };
}

let cachedMapsJson: { data: RainViewerMapsResponse | null; expiresAt: number } | null = null;

async function fetchRainViewerMaps(): Promise<RainViewerMapsResponse | null> {
  const now = Date.now();
  if (cachedMapsJson && now < cachedMapsJson.expiresAt) {
    return cachedMapsJson.data;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch('https://api.rainviewer.com/public/weather-maps.json', {
      signal: controller.signal
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = (await resp.json()) as RainViewerMapsResponse;
    cachedMapsJson = { data, expiresAt: now + 3 * 60_000 };
    return data;
  } catch {
    cachedMapsJson = { data: null, expiresAt: now + 60_000 };
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function ensureCloudPane(
  map: L.Map,
  options: { zIndex?: number; mixBlendMode?: 'normal' | 'screen' | 'multiply' } = {}
): HTMLElement {
  const { zIndex = 350, mixBlendMode = 'normal' } = options;
  const pane = map.getPane(CLOUD_PANE_NAME) || map.createPane(CLOUD_PANE_NAME);
  pane.style.zIndex = String(zIndex);
  pane.style.pointerEvents = 'none';
  pane.style.mixBlendMode = mixBlendMode;
  pane.style.filter =
    mixBlendMode === 'multiply'
      ? 'invert(0.92) hue-rotate(195deg) saturate(2.1) contrast(1.25)'
      : 'contrast(1.25) brightness(1.08) blur(0.5px)';
  pane.classList.remove('mix-blend-screen');
  return pane;
}

export function ensureCloudIrPane(
  map: L.Map,
  isNoaaFallback = false,
  basemap: 'dark' | 'light' = 'dark'
): HTMLElement {
  const pane = map.getPane(CLOUD_IR_PANE_NAME) || map.createPane(CLOUD_IR_PANE_NAME);
  pane.style.zIndex = '355';
  pane.style.pointerEvents = 'none';
  if (isNoaaFallback && basemap === 'light') {
    pane.style.mixBlendMode = 'multiply';
    pane.style.filter = 'invert(0.92) hue-rotate(195deg) saturate(2.1) contrast(1.25)';
  } else {
    pane.style.mixBlendMode = isNoaaFallback ? 'screen' : 'normal';
    pane.style.filter = isNoaaFallback
      ? 'saturate(1.6) contrast(1.25) sepia(0.3) hue-rotate(-15deg)'
      : 'saturate(1.6) contrast(1.25)';
  }
  return pane;
}

export function ensureRainPane(map: L.Map, useContrastFallback = false): HTMLElement {
  const pane = map.getPane(RAIN_PANE_NAME) || map.createPane(RAIN_PANE_NAME);
  pane.style.zIndex = '390';
  pane.style.pointerEvents = 'none';
  pane.style.mixBlendMode = 'normal';
  pane.style.filter = useContrastFallback ? 'saturate(1.5) contrast(1.25)' : 'none';
  return pane;
}

/**
 * Mounts seamless global geostationary cloud / Cloud-Top IR / RainViewer live radar layers:
 * - Global Clouds: RainViewer IR (/0/0_0.png, maxNativeZoom=5, maxZoom=18, mix-blend-screen contrast(1.35))
 *   with seamless NOAA nowCOAST global_longwave_imagery_mosaic WMS fallback (zero vertical split seams)
 * - Cloud-Top IR: RainViewer colorized IR (/4/1_1.png, maxNativeZoom=5, maxZoom=18) with NOAA thermal fallback
 * - Precipitation: RainViewer radar.past (/2/1_1.png, zIndex 390) with IMERG contrast fallback
 */
export function mountGeostationaryCloudOverlay(
  map: L.Map,
  options: {
    opacity?: number;
    mode?: 'clouds' | 'cloud_ir' | 'rain';
    mixBlendMode?: 'normal' | 'screen' | 'multiply';
    zIndex?: number;
    basemap?: 'dark' | 'light';
  } = {}
): () => void {
  const {
    opacity = 0.75,
    mode = 'clouds',
    mixBlendMode = 'normal',
    zIndex = 350,
    basemap = 'dark'
  } = options;
  let cancelled = false;
  const activeLayers: L.Layer[] = [];

  const attachLayer = (layer: L.Layer) => {
    if (cancelled) return;
    layer.addTo(map);
    activeLayers.push(layer);
  };

  if (mode === 'rain') {
    const owmKey = (import.meta as any).env?.VITE_OWM_API_KEY as string | undefined;
    if (owmKey) {
      ensureRainPane(map, false);
      attachLayer(
        L.tileLayer(`https://tile.openweathermap.org/map/precipitation_new/{z}/{x}/{y}.png?appid=${owmKey}`, {
          pane: RAIN_PANE_NAME,
          zIndex: 390,
          maxNativeZoom: 12,
          maxZoom: 18,
          opacity: 0.75,
          noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS,
          attribution: '&copy; OpenWeatherMap'
        })
      );
    } else {
      fetchRainViewerMaps().then((data) => {
        if (cancelled) return;
        const pastFrames = data?.radar?.past;
        const latestFrame =
          Array.isArray(pastFrames) && pastFrames.length > 0 ? pastFrames[pastFrames.length - 1] : null;

        if (data?.host && latestFrame?.path) {
          ensureRainPane(map, false);
          const rvRadarLayer = L.tileLayer(`${data.host}${latestFrame.path}/256/{z}/{x}/{y}/2/1_1.png`, {
            pane: RAIN_PANE_NAME,
            zIndex: 390,
            maxNativeZoom: 7,
            maxZoom: 18,
            opacity: 0.75,
            noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS,
            attribution: '&copy; RainViewer Live Radar'
          });

          let fallbackAttached = false;
          rvRadarLayer.on('tileerror', () => {
            if (fallbackAttached || cancelled) return;
            fallbackAttached = true;
            if (map.hasLayer(rvRadarLayer)) map.removeLayer(rvRadarLayer);
            ensureRainPane(map, true);
            attachLayer(
              L.tileLayer(
                'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate/default/default/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png',
                {
                  pane: RAIN_PANE_NAME,
                  zIndex: 390,
                  maxNativeZoom: 6,
                  maxZoom: 18,
                  opacity: 0.42,
                  noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS,
                  attribution: '&copy; NASA GPM IMERG'
                }
              )
            );
          });

          attachLayer(rvRadarLayer);
          return;
        }

        ensureRainPane(map, true);
        attachLayer(
          L.tileLayer(
            'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate/default/default/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png',
            {
              pane: RAIN_PANE_NAME,
              zIndex: 390,
              maxNativeZoom: 6,
              maxZoom: 18,
              opacity: 0.42,
              noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS,
              attribution: '&copy; NASA GPM IMERG'
            }
          )
        );
      });
    }
  } else if (mode === 'cloud_ir') {
    fetchRainViewerMaps().then((data) => {
      if (cancelled) return;
      const irFrames = data?.satellite?.infrared;
      const latestIrPath =
        Array.isArray(irFrames) && irFrames.length > 0 ? irFrames[irFrames.length - 1]?.path : null;

      if (data?.host && latestIrPath) {
        ensureCloudIrPane(map, false, basemap);
        const rvIrLayer = L.tileLayer(`${data.host}${latestIrPath}/256/{z}/{x}/{y}/4/1_1.png`, {
          pane: CLOUD_IR_PANE_NAME,
          maxNativeZoom: 5,
          maxZoom: 18,
          opacity: 0.78,
          noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS,
          attribution: '&copy; RainViewer Colorized IR'
        });

        let irErr = false;
        rvIrLayer.on('tileerror', () => {
          if (irErr || cancelled) return;
          irErr = true;
          if (map.hasLayer(rvIrLayer)) map.removeLayer(rvIrLayer);
          ensureCloudIrPane(map, true, basemap);
          attachLayer(
            L.tileLayer.wms('https://nowcoast.noaa.gov/geoserver/observations/satellite/wms', {
              pane: CLOUD_IR_PANE_NAME,
              layers: 'global_longwave_imagery_mosaic',
              format: 'image/png',
              transparent: true,
              version: '1.3.0',
              maxNativeZoom: 5,
              maxZoom: 18,
              opacity: 0.78,
              noWrap: true,
              bounds: SINGLE_WORLD_BOUNDS,
              attribution: '&copy; NOAA NCEP Seamless Global IR'
            })
          );
        });

        attachLayer(rvIrLayer);
        return;
      }

      // Seamless global geostationary IR mosaic (no Himawari/GOES vertical disk seams)
      ensureCloudIrPane(map, true, basemap);
      attachLayer(
        L.tileLayer.wms('https://nowcoast.noaa.gov/geoserver/observations/satellite/wms', {
          pane: CLOUD_IR_PANE_NAME,
          layers: 'global_longwave_imagery_mosaic',
          format: 'image/png',
          transparent: true,
          version: '1.3.0',
          maxNativeZoom: 5,
          maxZoom: 18,
          opacity: basemap === 'light' ? 0.65 : 0.78,
          noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS,
          attribution: '&copy; NOAA NCEP Seamless Global IR'
        })
      );
    });
  } else {
    // mode === 'clouds' (Global Clouds / Landslide Satellite Clouds)
    ensureCloudPane(map, { zIndex, mixBlendMode });
    let emptyTimer: ReturnType<typeof setTimeout> | null = null;

    const attachNoaaCloudFallback = () => {
      if (cancelled) return;
      attachLayer(
        L.tileLayer.wms('https://nowcoast.noaa.gov/geoserver/observations/satellite/wms', {
          pane: CLOUD_PANE_NAME,
          layers: 'global_longwave_imagery_mosaic',
          format: 'image/png',
          transparent: true,
          version: '1.3.0',
          maxNativeZoom: 5,
          maxZoom: 18,
          opacity,
          className: 'transition-opacity duration-300',
          noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS,
          attribution: '&copy; NOAA NCEP Seamless Global IR Satellite'
        })
      );
    };

    const owmKey = (import.meta as any).env?.VITE_OWM_API_KEY as string | undefined;
    if (owmKey) {
      attachLayer(
        L.tileLayer(`https://tile.openweathermap.org/map/clouds_new/{z}/{x}/{y}.png?appid=${owmKey}`, {
          pane: CLOUD_PANE_NAME,
          zIndex,
          maxNativeZoom: 12,
          maxZoom: 18,
          opacity,
          className: 'transition-opacity duration-300',
          noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS,
          attribution: '&copy; OpenWeatherMap'
        })
      );
    } else {
      fetchRainViewerMaps().then((data) => {
        if (cancelled) return;
        const irFrames = data?.satellite?.infrared;
        const latestIrPath =
          Array.isArray(irFrames) && irFrames.length > 0 ? irFrames[irFrames.length - 1]?.path : null;

        if (data?.host && latestIrPath) {
          const rvCloudLayer = L.tileLayer(`${data.host}${latestIrPath}/256/{z}/{x}/{y}/0/0_0.png`, {
            pane: CLOUD_PANE_NAME,
            zIndex,
            maxNativeZoom: 5,
            maxZoom: 18,
            opacity,
            className: 'transition-opacity duration-300',
            noWrap: true,
            bounds: SINGLE_WORLD_BOUNDS,
            errorTileUrl: TRANSPARENT_TILE_DATA_URL,
            attribution: '&copy; RainViewer Global Satellite IR'
          });

          let loadedTiles = 0;
          let failedTiles = 0;
          let swappedToFallback = false;

          const triggerFallback = () => {
            if (swappedToFallback || cancelled) return;
            swappedToFallback = true;
            if (emptyTimer) {
              clearTimeout(emptyTimer);
              emptyTimer = null;
            }
            if (map.hasLayer(rvCloudLayer)) {
              map.removeLayer(rvCloudLayer);
            }
            attachNoaaCloudFallback();
          };

          rvCloudLayer.on('tileload', () => {
            loadedTiles += 1;
          });

          rvCloudLayer.on('tileerror', () => {
            failedTiles += 1;
            if (failedTiles >= 3 && loadedTiles === 0) {
              triggerFallback();
            }
          });

          emptyTimer = setTimeout(() => {
            if (loadedTiles === 0) {
              triggerFallback();
            }
          }, 8000);

          attachLayer(rvCloudLayer);
        } else {
          attachNoaaCloudFallback();
        }
      });
    }

    return () => {
      cancelled = true;
      if (emptyTimer) clearTimeout(emptyTimer);
      activeLayers.forEach((l) => {
        if (map.hasLayer(l)) {
          map.removeLayer(l);
        }
      });
    };
  }

  return () => {
    cancelled = true;
    activeLayers.forEach((l) => {
      if (map.hasLayer(l)) {
        map.removeLayer(l);
      }
    });
  };
}
