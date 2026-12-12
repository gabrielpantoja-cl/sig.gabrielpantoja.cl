<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# sig.gabrielpantoja.cl — SIG de suelo

> **Open source** ([MIT](./LICENSE); data layers keep their own licences, see
> [README § Licencias](./README.md)). Read [CONTRIBUTING.md](./CONTRIBUTING.md)
> before a PR; conduct in [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md), security
> reports via [SECURITY.md](./SECURITY.md).

Next.js 16 App Router app: the map at `/` plus a data-health page at
`/estado`. Maps ~460k land
transaction points (curated records + SII sales with an exact parcel point, view
`referenciales_todas`, drawn from PMTiles by default) plus ~15 thematic layers from official Chilean
sources.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server on `localhost:3000` |
| `npm run build` | Production build |
| `npm run lint` | ESLint — required to merge |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm test` | Vitest 4 unit tests (`src/**/*.test.ts`, next to the module; `npm run test:watch`) |
| `npm run data:build` | Regenerate every static layer; one layer: `npm run data:build:<capa>` (`protected`, `urban`, `comunas`, `red-vial`, `red-drenaje`, `lineas-transmision`, `red-ferroviaria`, `catastro-fruticola`, `bioclima`) |
| `npm run data:build:ipt` | Index of MINVU zoning services (`src/lib/ipt-indice.json`); `data:check:ipt` exits 1 if MINVU changed (then review `src/lib/ipt-normas/`) |
| `npm run data:load:postgis [-- capa]` | Load official layers UNSIMPLIFIED into PostGIS `capas` for the ficha del predio (needs `ETL_DATABASE_URL`, role `etl_writer` from `db/capas.sql`; Node 22) |
| `npm run analytics:report [-- días]` | Internal usage report from `analytics.events` |

CI (`.github/workflows/lint.yml`) runs lint → typecheck → test → build on
**Node 22**; keep `engines.node` in `package.json` equal to the workflow's
`node-version`. In tests `server-only` is aliased to `test/server-only.ts`.

## Architecture

```
Browser → NEXT_PUBLIC_PUNTOS_URL/{manifest.json,points-<token>.json.gz} → static file (unfiltered points, PRIMARY)
Browser → NEXT_PUBLIC_PUNTOS_URL/referenciales-<token>.{csv,geojson}.gz → static file (unfiltered export, no 120k cap)
Browser → /api/{points,stats,export,facets,hexbins,conservadores} → Neon (web_readonly, SELECT)
Browser → /api/dataset → Neon (huella del conjunto: count + max timestamp; `s-maxage=30`)
Browser → /api/{suelos,vegetacional,humedales,propiedades-rurales}/* → official ArcGIS (validated proxy)
Browser → /api/ipt/{export,punto} → MINVU IPT ArcGIS (only services listed in src/lib/ipt-indice.json)
Browser → /api/{ndvi,relieve}/* → public COGs on AWS, rendered by our server
Browser → POST /api/analisis/predio → Neon PostGIS (capas.* + referenciales) + Copernicus COGs
Browser → /api/geocode → Nominatim/OSM (Chile only, cached proxy)
Browser → /api/analytics (sendBeacon) → Neon analytics.events (analytics_writer, INSERT)
Browser → /estado, monitors → /api/health, /api/estado/grilla → public daily backup-verification table + grid of the restored copy (NOT Neon)
Any client → src/proxy.ts (before CDN cache) on /api/{points,export} → api_* analytics events
```

- **No client-side DB access.** All data goes through `src/app/api/`.
- **MapView** is dynamically imported with `ssr: false` (Leaflet needs `window`); each thematic layer lives in its own hook under `src/components/map/`.
- **Layer families**: static files in `public/data/` built by `scripts/build-*.mjs` (with a `*.meta.json` provenance manifest); remote per-viewport PNGs (ArcGIS proxies via `useViewportRaster`, NDVI and Relieve rendered server-side); derived (value heat map from `/api/hexbins`); Neon points (CBR, Conservadores).
- **Point query («¿Qué hay aquí?»)**: ONE click handler, `usePointQuery.ts`, for every queryable layer. Do NOT add per-layer click popups; add a section there.
- **Permalink**: `src/lib/permalink.ts` + `usePermalink.ts` (`replaceState`, never `pushState`). A new layer must be added to `layerFlags` in `page.tsx` or it fails to compile.
- **Analytics** is privacy-first: closed event catalog in `src/lib/analytics-events.ts`, no tracking cookies, props carry field NAMES only — never filter values or user text.

**Before touching a layer or map feature, read its section in
[`docs/design-notes.md`](./docs/design-notes.md)** — it records the
load-bearing decisions (and the bugs that already shipped once). The full
key-files table lives there too. Invariants that are easy to break:

- Never use tiled WMS for the ArcGIS layers (~40 simultaneous GetMap collapse the state servers): one PNG per viewport.
- Raster overlays must be produced linear in EPSG:3857, never in degrees (bioclima once landed 287 km off).
- A 429 is OUR rate limit (60 req/min/IP, `enforce()`), never reported as the agency being down.
- Shared ramps (`bioclima-ramp.json`, `ndvi-ramp.json`, `rampPosition`) are read by both painter and legend — never duplicate them.
- The heat map always filters by a single `destino` and interpolates cell MEDIANS; the hex grid is never drawn.
- Urban norms in `src/lib/ipt-normas/` are transcribed from the ordinance with page and review date; never infer or fill a value. Every zoning output carries the «no reemplaza el CIP» notice.
- Transmission lines and the BCN railway are referential axes: never derive servidumbres or the faja vía with buffers; the railway's `Activ_2016` is the 2016 status, never the current one. Catastro frutícola `vintage` is the survey year, never the planting year. Relieve is a DSM and its Copernicus licence notice is mandatory.
- Do NOT add CARTO or Stadia basemaps (they require API keys). The basemap preference is read via `useSyncExternalStore`, not `useState` + `useEffect`.
- `/api/version` is the only route that skips `enforce()` and must stay `no-store`.
- The CBR data routes are keyed by the dataset token: `useCbrData` resolves `/api/dataset` FIRST and attaches `?ds=<token>` to points, stats, facets and hexbins. Without it the CDN serves the pre-load copy for up to a day while any filter shows the new data — the bug that made the map look like it hid the old years. The param is `ds`, never `v` (`v` is the permalink viewport).
- The unfiltered map load reads the static points file FIRST (`src/lib/points-snapshot.ts`) and falls back to `/api/points` only if it fails — never the other way round, or the database quota is spent anyway. `db/exportar-puntos.sql` must return exactly the `/api/points` columns (`MapPoint`), and `db/exportar-{csv,geojson}.sql` exactly the `/api/export` ones; change them together (a test enforces it) — and the reviewed copy that the publishing host runs must be updated too (location in `AGENTS.local.md`).
- `/estado`, `/api/health` and `/api/estado/grilla` must never query Neon: a monitor polling every few minutes would keep its compute awake and burn the transfer quota.

## Environment

`NEON_DATABASE_URL` in `.env.local` (and Vercel), never `NEXT_PUBLIC_`. Get it
with `npx vercel link` once, then
`npx vercel env pull .env.local --environment=development`. Without it the CBR
routes answer 500 but every other layer works.

Optional `FALLBACK_DATABASE_URL`: read-only role on the daily restored copy of
the same tables. `getSql()` (`src/lib/neon.ts`) falls back to it when a Neon
query fails (e.g. the monthly network-transfer quota is exhausted) and retries
Neon after 5 min. The ficha del predio (`capas.*`) has no copy and still fails.

Optional `/estado`: `ESTADO_SUPABASE_URL` + `ESTADO_SUPABASE_KEY` (publishable
key; see `docs/estado.md`). Without them the page shows «no disponible».

Optional analytics: `ANALYTICS_DATABASE_URL` (role `analytics_writer`, see
`db/analytics.sql`) and `ANALYTICS_SALT`. Locally use
`ANALYTICS_REPORT_DATABASE_URL` for the report, NOT `ANALYTICS_DATABASE_URL`
(dev would write events).

## Data & privacy

Exposed per point: `lat, lng, monto, montoUf, anio, comuna, predio, superficie, rol, destino, fechaEscritura, fechaInscripcion, fojas, numero, conservador` (contract: `MapPoint` in `src/lib/types.ts`).
`rol` IS intentionally public (SII identifier, not PII under Ley 19.628).

## Versioning

SemVer, currently **1.0.0** (`package.json`, `src/lib/version.ts` and
`docs/openapi.yaml` `info.version` must agree; a test checks the last two).
Since 1.0.0 the `/api/*` contract is frozen: MAYOR = an incompatible change to
it (or to the data licence/attribution), shipped only after 90 days of
`Deprecation`/`Sunset` headers (`docs/api-contrato.md` § 5). MENOR = a
user-visible capability ships or a compatible API addition; PARCHE = fixes,
styling, data regeneration. Tag each release (`v0.2.0`) and record it in `CHANGELOG.md`.
The update monitor triggers on `BUILD_ID`, so un-bumped deploys still notify.

## Conventions

- **Tailwind CSS v4** via `@tailwindcss/postcss` (no v3 config file); design tokens (colour, radius, z-index scale) in `src/app/globals.css`, never literal values; dark mode follows the system (`prefers-color-scheme`, so Tailwind's default `dark:`), there is no theme switcher — see `docs/design-notes.md` § Design system
- **Path alias** `@/` → `src/`; TypeScript strict, `bundler` resolution; ESLint flat config
- **Semicolons** in source files
- Commit straight to `main` for routine work; use `feat/**`, `fix/**`, `chore/**`, `docs/**` branches for large or experimental changes

## Documentation

- `docs/design-notes.md` — per-layer and per-feature design decisions + full key-files table
- `docs/arquitectura-capas.md` — layer catalog + recipe for a new layer (READ before adding one)
- `docs/estado.md` — `/estado` and `/api/health`: data source, levels, why they never query Neon
- `docs/estadisticas.md` — how the stats panel is computed (READ before touching `/api/stats` or `StatsFields`)
- `docs/teselas-transacciones.md` — `.pmtiles` contract with the publisher (`grupos` z4–11, `alta` z12–14, validation)
- `docs/fuentes-gis-chile.md` — catalog of official Chilean GIS sources and verified endpoints
- `docs/roadmap.md` — current state and prioritized backlog (board, under 400 lines; done work goes to `CHANGELOG.md`)
- `docs/planes/` — plans in progress (heat map, IPT zoning, report sheets, KML labels); once done, summarise in `design-notes.md` and delete
- `docs/investigacion/` — per-source research (IGM chart, DGA water rights, SERNAGEOMIN, SII cadastre)
- `docs/preservacion-datos.md` — data preservation and verifiable public cut
- `docs/codigos-destino-sii.md` — SII destino codes (the heat map's single-destino filter)
- `docs/historico/auditoria-ux-2026-08.md` — closed UX audit from a power GIS user's perspective

## HARD RULES

- **NEVER expose** `comprador`, `vendedor`, `rut`, `user_id`, `observaciones` (PII under Ley 19.628) — never SELECTed: each route lists its columns explicitly. Checklist before touching `src/app/api/`: the `api-pii-review` skill
- **NEVER use `NEXT_PUBLIC_`** for database credentials
- **NEVER add client-side DB access**
- **NEVER commit `.env.local`** or any real `.env*` file; editing them needs explicit approval (tracked templates like `.env.example` are fine)
- **NEVER remove semicolons**
- **NEVER `--force` push to `main`** — blocked by the `Protect main` ruleset; the `ESLint + TypeScript` check (lint, typecheck, tests, build) runs on every push. Run `npm run lint` before pushing.

## AI tooling

Read by Claude Code, OpenCode, Codex and others. This file is the single
source of truth; per-machine overrides (paths, model, providers, permissions)
live in the gitignored `AGENTS.local.md`. `CLAUDE.md` / `CLAUDE.local.md` are
shims that import them. `opencode.json` is committed with permissions and
instruction wiring only — no model, which stays a per-machine choice.

**Dual config: `.claude/` is canonical** for everything both tools can share,
so Claude Code and OpenCode read the same files:

- `.claude/skills/<name>/SKILL.md` — read natively by both (no link needed).
- `.claude/commands/*.md` — `/slash` commands; OpenCode reaches them through
  the `.opencode/commands` junction. Run `npm run agents:link` once per clone
  (gitignored, idempotent).
- Permissions: `.claude/settings.json` and `opencode.json` carry the SAME
  rules in each tool's syntax — edit both together. They deny reading/editing
  `.env*` / `.dev.vars*` (except the `.example` templates) and force-push,
  ask before build, deploy, `data:*` and Vercel/Wrangler production commands,
  and allow lint/typecheck/test.
- Git `pre-push` hook (`.githooks/pre-push`, enabled by `npm run agents:link`
  via `core.hooksPath`): runs lint → typecheck → test and cancels the push on
  failure, for humans and every agent alike. Agents are denied
  `--no-verify` and touching `core.hooksPath`.

`.opencode/agents/` stays OpenCode-only (its `permission:` frontmatter is not
Claude's `tools:`): `orchestrator.md` (primary coordinator, deny-by-default
delegation) and read-only specialists `*-agent.md` (keep them read-only).
Layout details in [`.claude/README.md`](./.claude/README.md). This is a public
repo: agent prompts must never contain credentials, private appraisal content
or machine-specific secrets.
