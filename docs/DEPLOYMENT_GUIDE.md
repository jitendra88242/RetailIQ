# RetailIQ — Enterprise Deployment & Operations Guide
**Product:** RetailIQ — AI-Powered Sales Forecasting & Inventory Intelligence  
**Document Version:** 2.0.0 (Production Master)  
**Target Environments:** Local Development, Docker Containers, Streamlit Community Cloud, Vercel / Node.js Host  

---

## 1. System Architecture Overview

RetailIQ comprises two symbiotic deployment tiers:

```
                      ┌──────────────────────────────────────────────┐
                      │              Incoming Users / Web            │
                      └──────────────────────┬───────────────────────┘
                                             │
                       ┌─────────────────────┴────────────────────┐
                       │                                          │
                       ▼                                          ▼
           ┌───────────────────────┐                  ┌───────────────────────┐
           │   Next.js 15+ Site    │                  │  Streamlit App Engine │
           │   Port 3000 (Vercel)  │ ──── Link ────▶  │   Port 8501 (Cloud)   │
           │ Marketing, Pitch &    │                  │ Interactive Analytics │
           │ Benchmarks Showcase   │                  │ & Forecast Simulation │
           └───────────────────────┘                  └───────────┬───────────┘
                                                                  │
                                                      ┌───────────┴───────────┐
                                                      │ RetailIQ ML Engine    │
                                                      │ - Recursive Inferrer  │
                                                      │ - HGB & RF Models     │
                                                      │ - ECB Currency Engine │
                                                      │ - Inventory Planner   │
                                                      └───────────────────────┘
```

1. **Enterprise Application Layer (Streamlit on Python 3.11):**
   - Location: `app/Home.py` and `app/pages/*.py`
   - Role: Real-time interactive forecasting, store exploration, SKU inventory simulation, replenishment optimization, and dual-theme UI rendering.
2. **Product Presentation Layer (Next.js 15 on Node 20+):**
   - Location: `website/`
   - Role: SaaS marketing landing page, interactive sticky scroll story, transparent benchmark audit comparisons, and pitch presentation.

---

## 2. Local Environment Setup

### 2.1 Python Environment & Dependencies
Ensure Python 3.11.x is installed.

```bash
# Clone the repository
git clone https://github.com/jitendra88242/RetailIQ.git
cd RetailIQ

# Create and activate virtual environment
python -m venv .venv
# On Windows:
.venv\Scripts\activate
# On Linux/macOS:
source .venv/bin/activate

# Install dependencies
pip install --upgrade pip setuptools wheel
pip install -r requirements.txt
```

### 2.2 Verify System Integrity
Before running or deploying, execute the complete quality gate:

```bash
# 1. Static compilation check
python -m compileall -q app retailiq tests

# 2. Dependency tree check
pip check

# 3. Unit & Integration test suite (74 tests)
python -m unittest discover tests

# 4. Feature parity & calendar integrity check
python -m unittest tests/test_c1_feature_alignment.py
```

### 2.3 Launching the Local Streamlit App
```bash
streamlit run app/Home.py --server.port 8501
```
Access the application at `http://localhost:8501`.

### 2.4 Launching the Local Next.js Website
```bash
cd website
npm install
npm run dev
```
Access the landing page at `http://localhost:3000`.

---

## 3. Containerized Deployment (Docker & Docker Compose)

### 3.1 Streamlit Dockerfile (`Dockerfile.streamlit`)
Create `Dockerfile` at the project root:

```dockerfile
# Multi-stage lightweight Python runtime
FROM python:3.11-slim AS base

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install Python requirements
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application source code and models
COPY app/ ./app/
COPY retailiq/ ./retailiq/
COPY models/ ./models/
COPY data/processed/ ./data/processed/
COPY docs/ ./docs/

# Streamlit network and performance configuration
ENV STREAMLIT_SERVER_PORT=8501
ENV STREAMLIT_SERVER_HEADLESS=true
ENV STREAMLIT_SERVER_ENABLE_CORS=false
ENV STREAMLIT_SERVER_ENABLE_XSRF_PROTECTION=true
ENV PYTHONUNBUFFERED=1

EXPOSE 8501

HEALTHCHECK CMD curl --fail http://localhost:8501/_stcore/health || exit 1

ENTRYPOINT ["streamlit", "run", "app/Home.py"]
```

### 3.2 Next.js Dockerfile (`website/Dockerfile`)
```dockerfile
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci

FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED 1
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV production
ENV NEXT_TELEMETRY_DISABLED 1

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

EXPOSE 3000
ENV PORT 3000
ENV HOSTNAME "0.0.0.0"

CMD ["node", "server.js"]
```

### 3.3 Production Docker Compose Orchestration (`docker-compose.yml`)
```yaml
version: '3.8'

services:
  retailiq-app:
    build:
      context: .
      dockerfile: Dockerfile
    container_name: retailiq_streamlit
    restart: always
    ports:
      - "8501:8501"
    environment:
      - STREAMLIT_SERVER_PORT=8501
      - STREAMLIT_THEME_BASE=dark
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8501/_stcore/health"]
      interval: 30s
      timeout: 10s
      retries: 3

  retailiq-web:
    build:
      context: ./website
      dockerfile: Dockerfile
    container_name: retailiq_marketing
    restart: always
    ports:
      - "3000:3000"
    environment:
      - NEXT_PUBLIC_STREAMLIT_URL=http://localhost:8501
    depends_on:
      - retailiq-app
```

Run both services with:
```bash
docker-compose up -d --build
```

---

## 4. Cloud Platform Deployments

### 4.1 Deploying Streamlit on Streamlit Community Cloud
1. Push code to GitHub: `https://github.com/jitendra88242/RetailIQ.git`.
2. Connect repository on [share.streamlit.io](https://share.streamlit.io).
3. Set **Main file path**: `app/Home.py`.
4. Python version: `3.11`.
5. Verify that `requirements.txt` includes all runtime packages (`scikit-learn>=1.4.0`, `plotly`, `pandas`, `requests`, `joblib`).

### 4.2 Deploying Marketing Website on Vercel
1. Import repository on [Vercel](https://vercel.com).
2. Set **Root Directory** to `website`.
3. Framework Preset: `Next.js`.
4. Configure Environment Variable:
   - `NEXT_PUBLIC_STREAMLIT_URL` = `https://retailiq.streamlit.app` (or your production Streamlit URL).
5. Deploy.

---

## 5. Model Artifact & Data File Integrity Checklist

Before any production release, verify that all serialized models and datasets match the expected artifacts:

| Path | Purpose | Required Filesize / Verification |
| :--- | :--- | :--- |
| `data/processed/train_features_sample.csv` | Calendar-reconstructed training cohort | Exact 9,420 rows $\times$ 48 columns |
| `models/hist_gradient_boosting.joblib` | Production HGB model | Trained on zero-leakage $T_0$ features |
| `models/hist_gradient_boosting_meta.json` | Model feature metadata | Contains 44 feature names & 9.00% WAPE |
| `models/random_forest.joblib` | Secondary ensemble model | Calibrated RF model |
| `models/ridge_regressor.joblib` | Linear regularized baseline | L2 regularized regression weights |
| `docs/forecasting_benchmark_results.json` | Audited benchmark results | 42-day fixed origin evaluation matrix |

---

## 6. Monitoring & Operational Troubleshooting

1. **Handling Missing Exogenous Features at Inference:**
   - If user leaves future promotion flags unset, default assumption is `Promo = 0`.
   - The recursive inferrer defensively imputes closed Sundays (`DayOfWeek == 7 -> Open = 0`) unless store has a known 7-day operating schedule.
2. **ECB Currency Cache Invalidation:**
   - Real-time ECB rates are cached in memory for 24 hours. If network access to the ECB XML feed is blocked, the engine falls back to calibrated reference rates (EUR:USD = 1.0850, EUR:INR = 90.25).
3. **Memory Footprint:**
   - `HistGradientBoostingRegressor` inference consumes $< 15$ MB RAM.
   - Streamlit cache decorator `@st.cache_resource` ensures datasets and trained models are loaded once into shared memory across concurrent browser sessions.

