/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ops: {
          bg: '#0B1120',
          panel: '#0F172A',
          card: '#111B30',
        },
        navy: {
          900: '#0a1128',
          800: '#101f42',
          700: '#1c2e58',
          600: '#2b4170'
        },
        imd: {
          blue: '#1b365d',
          accent: '#0284c7',
          red: '#dc2626',
          orange: '#ea580c',
          yellow: '#ca8a04',
          green: '#16a34a'
        }
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'radar-ping': 'radarPulse 2s cubic-bezier(0, 0, 0.2, 1) infinite'
      },
      keyframes: {
        radarPulse: {
          '0%': { transform: 'scale(0.8)', opacity: '1' },
          '100%': { transform: 'scale(2.4)', opacity: '0' }
        }
      }
    },
  },
  plugins: [],
}
