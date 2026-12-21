# SITREP — OSINT Console

Real-time situation dashboard for Indonesia: incident news, social signals, disaster tracking, markets, and live CCTV/TV — all in one local-first web console.

![SITREP dashboard](docs/screenshot.jpg)

## Features

- **News wire** — aggregated RSS feeds with dedup and classification, plus a built-in reader that strips ads/trackers and extracts clean article text + media. The reader punches through paywalls and bot walls (direct → bot-UA → AMP → proxy → Jina → Firecrawl fallbacks)
- **Social monitor** — X and Threads ingestion with query chips, per-topic lazy fetch, author-diversity caps, signal clustering, and in-app reading: posts open in a clean reader pane (thread context for X, full post + replies for Threads) without leaving the console
- **Situation alerts** — triage panel fusing social distress signals, incident clusters, and failed-source notices into one actionable digest
- **Live TV dock** — floating mini-player with an international channel lineup, draggable and dockable to screen edges
- **Markets** — stock/index quotes with trend chips
- **24h retention** — incidents and history persist across restarts via `data/` state
- **Globe** — 3D view of geolocated incidents from the last 24h, each point linked back to its news/social source. Auto-focuses on breaking incidents (volcanoes and M≥5 quakes ranked first) with a toast announcement for every jump

  <table><tr>
    <td><img src="docs/globe.jpg" alt="3D globe with 24h incident points"></td>
    <td><img src="docs/globe-2.jpg" alt="Globe close-up with incident detail"></td>
  </tr></table>
- **Incident map** — Leaflet detail view for hazards and environment: BMKG earthquakes/volcano/weather warnings, air quality (AQMS), wildfire hotspots (SiPongi + NASA FIRMS), rain radar (RainViewer timeline + BMKG), Himawari-9 satellite layers (IR / natural color / water vapor / rainfall), wind particles, and CCTV camera markers

  ![Map layers: weather, air quality, wildfire hotspots](docs/map-conditions.jpg)
- **Live flights & ships** — ADS-B aircraft and AIS vessel positions tracked live over Indonesia and surroundings

  ![Default map with live flights and ships](docs/map-traffic.jpg)
- **Traffic & routing** — TomTom traffic flow and incidents, TransJakarta transit positions, plus an A→B route planner with a live traffic probe for departure decisions

  ![Traffic incidents, routing and road conditions](docs/map-traffic-conditions.jpg)
- **Satellite** — Copernicus Sentinel-2 L2A tile proxy (CDSE) with quota caps and disk cache

  ![Sentinel-2 true-color overlay via Copernicus](docs/map-copernicus.jpg)
- **CCTV/TV gateway** — HLS/VHS proxy with segment caching, playlist rewriting, fMP4 init-segment (#EXT-X-MAP) and continuous MJPEG stream frame extraction, dedicated Pantau Banjir & Kali monitoring (DSDA Jakarta Waduk Pluit, Tangerang floodgates, Kali Ciliwung), and a curated camera catalog (BPJT, Jogja, Molecool, international channels)
- **SITREP AI** — optional retrieval-grounded assistant for natural-language CCTV, news, incident, weather, and situation queries. Without an AI key it returns deterministic retrieval results; with an OpenAI-compatible provider it adds grounded summaries from retrieved records.
- **Riwayat SITREP AI** — sesi percakapan persisten per principal autentikasi, dengan judul dari pesan pertama, pembukaan ulang, penghapusan manual, dan kedaluwarsa backend setelah 48 jam tanpa aktivitas. Data disimpan sebagai `sitrep-ai-conversations.json` di `SITREP_DATA_DIR`.

  ![Live CCTV camera grid](docs/cctv.jpg)

## Stack

- **Backend:** `server.js` (HTTP gateway, routing, auth) + modular domain services in `src/` — Node.js ≥24, native `http` + `franc` (only runtime dep)
- **Worker:** `vendor/threads_*.py` — Python 3 + `curl_cffi` (pinned in `requirements.txt`)
- **Frontend:** Modular client architecture under `src/client/` (`styles/`, `dom/`, `data/`, `scripts/`) compiled deterministically via zero-dependency `scripts/build-client.js` into `public/index.html` (single-request sub-50ms paint) with versioned UMD browser cores (`public/cctv-core.js`, `public/signals.js`, `public/wire-core.js`, `public/wxicons.js`)

## Quickstart

```bash
# needs: node >=24, python3
npm ci
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt

cp .env.example .env   # fill in whatever credentials you have
node server.js         # or: bash start.sh
```

Open `http://localhost:8787`. The frontend auto-detects the API (same-origin, `?api=`, or `localhost:8787`).

By default the server binds to **`127.0.0.1`** in local mode — the dashboard works out of the box via an injected `<meta name="sitrep-token">`, and refuses to bind non-loopback without `SITREP_PUBLIC=1`, `SITREP_USERS`, or explicit `SITREP_ALLOW_LAN_TOKEN=1`. Never commit `.env`.

## Configuration

All secrets come from env / `.env` (auto-loaded by `server.js`, real env wins). The short version:

| Key | Purpose |
|---|---|
| `TOMTOM_API_KEY` | Traffic/routing on the map |
| `AISSTREAM_API_KEY` | AIS vessel stream (WebSocket) |
| `NASA_FIRMS_API_KEY` | Wildfire hotspots |
| `FIRECRAWL_API_KEY` | Reader fallback for anti-bot sites |
| `JINA_API_KEY` | Reader fallback (optional) |
| `CDSE_CLIENT_ID`, `CDSE_CLIENT_SECRET` | Copernicus Sentinel-2 tiles |
| `X_AUTH_TOKEN`, `X_CT0` | X session cookies (multi-account via `X_AUTH_TOKEN_2..10`) |
| `SITREP_AI_API_KEY` | Optional server-side key for SITREP AI summaries |
| `SITREP_AI_BASE_URL`, `SITREP_AI_MODEL` | Optional OpenAI-compatible endpoint and model |
| `SITREP_PUBLIC` / `SITREP_USERS` / `SITREP_AUTH_SECRET` | Deployment auth modes |
| `PORT` / `SERVER_PORT` | Listen port (default `8787`) |

> **⚠️ Use burner accounts for X/Threads — never your primary.** Social ingestion works by replaying browser session cookies through unofficial scraping. That violates both platforms' Terms of Service, gets accounts rate-limited or banned regularly, and the risk sits entirely with whoever supplies the cookies. Dedicate throwaway accounts to this, keep your main accounts far away, and expect cookies to expire without warning.

Everything else — tuning knobs, rate limits, cache sizes, NLP adapter, HLS gateway settings — lives in [`.env.example`](.env.example). `config.json` is non-secret only (hosts, port, CCTV tuning); the server warns at boot if credential-looking fields show up there.

## Security modes

Three fail-closed auth modes, summarized in 10 seconds:

- **Local token (default):** loopback only, token injected into `GET /`. Headless clients use the `x-sitrep-token` header.
- **Public (`SITREP_PUBLIC=1`):** anonymous read-only `viewer` role, no token in HTML. Set `SITREP_TRUST_PROXY=1` behind a reverse proxy.
- **Session (`SITREP_USERS` + `SITREP_AUTH_SECRET`):** login + RBAC (`viewer`/`operator`/`admin`) + CSRF checks for private deployments.

Full model, SSRF/DNS-pinning details, and reporting policy: [`SECURITY.md`](SECURITY.md).

## Project layout

```text
server.js                API surface, auth guard, boot + service wiring
scripts/build-client.js  deterministic zero-dependency compiler & watcher (<3ms)
src/client/              modular frontend source tree:
                         ├── styles/   (14 domain CSS modules: tokens, console, wire, cctv, map, hud, etc.)
                         ├── dom/      (6 structural HTML components: sprites, header, ticker, console, etc.)
                         ├── data/     (cams.json camera catalog)
                         └── scripts/  (12 feature modules: auth, globe, toasts, market, social, wire, cctv, etc.)
src/                     modular domain services & core engines (24 modules):
                         ├── news-service, reader-service, social-service
                         ├── cctv-gateway, cctv-catalog
                         ├── security (SSRF guard, DNS-pinning, TLS chain repair)
                         ├── geo-sensors, geocode, tomtom, copernicus
                         ├── indonesian-nlp, nlp-adapter, feedtext, assessment, evmerge
                         ├── article-extract, article-media (reader engine)
                         ├── social, social-cluster, social-history, social-diagnostics, xpool
                         └── market, metrics
*.js (root shims)        16 backward-compatibility shims forwarding to src/*
public/index.html        compiled production console (single-flight, sub-50ms FCP)
public/*.js              versioned UMD browser modules (cctv-core, signals, wire-core, wxicons)
vendor/                  Python Threads scraper (see vendor/THREADS-SCRAPER-LICENSE)
geo/                     Indonesian gazetteer & village index
tests/                   node:test suite (284+ tests) — npm test
```

## Frontend Architecture & Modularization

The frontend combines clean developer modularity with high-performance, single-flight tactical delivery:

- **Source Modularization (`src/client/`):**
  - **`styles/` (14 modules):** Discrete domain style definitions for tokens, header, ticker, console, situasi, wire, cctv, social, map, hud, tv-foot, reader, responsive, and toasts.
  - **`dom/` (6 components):** Isolated markup fragments for SVG sprites, top header navigation, breaking ticker bar, four-column tactical console, footer telemetry, and full-screen CCTV lightbox.
  - **`data/cams.json`:** Curated catalog of traffic, toll road, and Pantau Banjir river cameras.
  - **`scripts/` (12 modules):** Decoupled client logic covering authentication, canvas 3D globe, toast notifications deck, market data/charts, social feeds, newswire pipeline, CCTV streaming and adaptive grid, Leaflet incident layers, floating live TV dock, in-app reader, and application bootstrapper.

- **Zero-Dependency Build Pipeline (`scripts/build-client.js`):**
  - Instantaneous deterministic compilation (<3ms) using native Node.js builtins.
  - Generates production-ready `public/index.html` without bundler bloat, node_modules overhead, or external build tools.
  - **`npm run build:client`**: Compiles `src/client/` into `public/index.html`.
  - **`npm run watch:client`**: Watches `src/client/` and automatically recompiles on changes.
  - **`npm run check:client`**: Validates in CI that `public/index.html` matches `src/client/` byte-for-byte with zero drift.

## Deploy

Needs a host with a persistent process + writable filesystem + outbound WebSocket (VPS `systemd`/`pm2`, Railway/Render with a persistent disk, or Docker).

```bash
docker build -t sitrep .
docker run -d --name sitrep -p 8787:8787 \
  -e SITREP_PUBLIC=1 -e SITREP_TRUST_PROXY=1 \
  --env-file .env -v sitrep-data:/app/data \
  sitrep
```

Mount a volume for `/app/data` or history, caches, and market state die on every redeploy.

## Limitations

Honest scope, so you know what you're running:

- **X/Threads coverage is best-effort.** Upstream rate limits and scraper breakage mean quiet periods happen; the UI shows a "collector running" state during cold starts instead of faking data.
- **Social topics are fixed** in `social.js` (`SOC_TOPICS`) — not user-configurable at runtime.
- **CCTV catalog is curated, not exhaustive** — streams die when upstream sources change their URLs.
- **Copernicus tiles are quota-capped** (CDSE free tier) — heavy zoom/pan sessions can hit the daily cap.
- **Single-instance.** No clustering, no multi-tenant isolation — run one process per deployment.
- **News classification is heuristic** (Indonesian keyword/NLP rules) — expect false positives/negatives on edge cases.

## Development

```bash
npm run build:client          # compile src/client/ into public/index.html
npm run watch:client          # watch src/client/ for live frontend edits
npm run check:client          # verify public/index.html is in sync with src/client/
npm test                      # full suite (tests/*.js)
node scripts/audit-reader.js  # reader audit: [maxPerSource] [baseUrl]
```

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for setup, code rules, and PR expectations.

## License & attribution

SITREP code is MIT — see [`LICENSE`](LICENSE). Vendored code, libraries, and third-party datasets keep their own terms, listed in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). Notably, `geo/desa-kelurahan-big.json` derives from Indonesian government (BIG) administrative boundary data — verify redistribution terms before mirroring.
