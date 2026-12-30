<div align="center">

# 🌪️ CHAKRA-AI
### Multi-Hazard Environmental Monitoring & Early Warning Platform

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Cloudflare%20Workers-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://chakra-ai.ombhujbal4545.workers.dev)
[![React](https://img.shields.io/badge/React-TypeScript-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)

Real-time intelligence for **cyclones, landslides, earthquakes, and volcanoes** — powered by live satellite overlays, Bayesian slope modeling, and multi-source consensus feeds.

**[Launch Live App →](https://chakra-ai.ombhujbal4545.workers.dev)**

</div>

---

## ✨ Key Features

- **🌀 Cyclone Monitoring:** Multi-basin tropical cyclone tracking with interactive maps and coastal risk visualization.
- **⛰️ Landslide Intelligence & 1–6 Day Early Warning:** Calibrated Bayesian slope engine with antecedent/forecast rainfall vs. root-zone soil saturation charts (27–81 cm), **NOAA NCEP Global IR satellite cloud overlays**, and crowd-sourced geo-tagged field reporting.
- **🌋 Volcano & 🌎 Earthquake Tracking:** Live global seismic and volcanic activity feeds mapped in real time.
- **🏔️ Global Avalanche Monitoring:** 18 alpine avalanche corridors across the Himalayas, European Alps, North America, Japan, Andes, and Oceania using Open-Meteo snowfall, snow depth, wind-slab drift, and >2°C freeze-thaw danger scoring (Levels 1–5).
- **📡 Multi-Source Consensus:** Aggregates open geophysical and meteorological feeds without relying on paid APIs.

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS, Leaflet |
| **Backend** | FastAPI (Python), SQLite |
| **Deployment** | Cloudflare Workers (Frontend) & Render (Backend) |
| **Data Sources** | Open-Meteo, NASA EONET, USGS Seismic, GDACS, NOAA NCEP WMS |

---

## 🚀 Local Development

```bash
# 1. Clone the repository
git clone [https://github.com/ombhujbal03/chakra-ai.git](https://github.com/ombhujbal03/chakra-ai.git)
cd chakra-ai

# 2. Install frontend dependencies
npm install

# 3. Start the dev server
npm run dev
```

To build for production:

```bash
npm run build
```

---

## 👤 Author

**Om Dattatray Bhujbal**  
- GitHub: [@ombhujbal03](https://github.com/ombhujbal03)
- Live App: [chakra-ai.ombhujbal4545.workers.dev](https://chakra-ai.ombhujbal4545.workers.dev)
