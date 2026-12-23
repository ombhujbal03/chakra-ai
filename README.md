# CHAKRA-AI

**Multi-Hazard Early Warning & Intelligence Platform** covering **Cyclone**, **Landslide**, **Volcano**, and **Earthquake** monitoring with live consensus verification, interactive GIS visualizations, and role-based command workflows.

---

## Features

### 1. Cyclone Command (`QUIET` / Active / Benchmark Drills)
- **Live Global Watch:** Interactive Leaflet GIS map with ambient global wind, temperature/SST, and pressure layers. Storm-centered vortex animation activates only when an active cyclone is tracked or a historical benchmark drill (`MAHAVEG` / `AMPHAN`) is loaded.
- **Tactical Evacuation:** Coastal surge clearance charts (`MCS-101`, `MCS-102`, `MCS-103`) and an **Agentic AI Co-Pilot** slide-over drawer.
- **Past Cyclones Archive & SAR Vision:** Historical storm records and damage assessment views.

### 2. Landslide Watch
- **1–6 Day Slope Early Warning:** Multi-source consensus and freshness verification across live data feeds with a 12-day hydrograph.
- **Past Landslides Archive:** Detailed historical case studies (e.g., Malin Landslide) with technical breakdowns.
- **Calibration & Field Reports:** Live model validation metrics (`FastAPI Live · 2021–2024 Holdout`) and role-based field incident reporting.
- **Ghat Blockage Matrix:** Corridor risk tracking for slope instability.

### 3. Volcano Watch
- **Live Global Volcano Watch:** Monitors 1,250 Holocene volcanoes, tracking active eruptions (e.g., Kilauea), unrest alerts, and thermal hotspots.
- **Historical Eruptions Archive:** Case studies and regional volcano detail cards (e.g., East African Rift, Barren Island).
- **Ashfall & Aviation Matrix:** Aviation color code dispatch and corridor monitoring.

### 4. Earthquake Risk (`QUAKECAST-24`)
- **Live 24h Forecast:** 24-hour probabilistic seismic risk monitoring over live USGS global catalogs with a `1° × 1°` grid inspector on an Esri basemap.
- **Verification & Backtest:** Interactive reliability calibration curve with hover tooltips across probability bins.
- **Recent M4+ Catalog:** Live filterable catalog of recent M4+ seismic events.

### Role-Based Access Control (RBAC)
- Switch between **IMD – RSMC** and **NDRF / SDMA** command views, dynamically tailoring sub-tabs such as **Field Incident Reports**.

---

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Leaflet
- **Backend:** Python, FastAPI, SQLite
- **Data Integrations:** USGS, NASA EONET, Open-Meteo, GDACS

---

## Project Structure

```text
chakra-ai/
├── backend/
│   ├── main.py                  # FastAPI entry point & API routes
│   ├── database.py              # SQLite database management
│   ├── consensus.py             # Cyclone consensus engine
│   ├── landslide_consensus.py   # Landslide consensus & freshness engine
│   ├── volcano_consensus.py     # Volcano consensus engine
│   ├── quakecast.py             # QUAKECAST-24 seismic forecasting module
│   └── requirements.txt         # Python dependencies
├── src/
│   ├── components/              # Header, Sidebar, GISMap, SlideOverDrawer, etc.
│   ├── context/                 # Global state context
│   ├── data/                    # Basin configs & static reference data
│   ├── services/                # API clients & archive stores
│   ├── types/                   # TypeScript interfaces
│   ├── views/                   # Cyclone, Landslide, Volcano & Earthquake views
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── index.html
├── package.json
└── vite.config.ts
