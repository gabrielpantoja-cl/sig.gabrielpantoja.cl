# sig.gabrielpantoja.cl — Land GIS

An interactive map of land transactions across most of Chile, published as a
**publicly accessible dataset** and
compiled by the project from public records of Chile's Internal Revenue Service
(*Servicio de Impuestos Internos*, SII) and Real Estate Registries
(*Conservadores de Bienes Raíces*, CBR). It combines transaction records with official thematic
layers such as protected areas, urban boundaries, administrative boundaries,
the national road network, fruit-growing cadastres, and agricultural soils.

The project is designed as an ecoinformatics research tool and as a practical
reference for professionals working on court-ordered appraisals and
expropriations.

![Map of south-central Chile with clustered CBR transactions, protected areas and communal boundaries, and the layer panel open](./docs/assets/screenshot-capas.png)

## Technology stack

- **Next.js 16** (App Router), **React 19**, and **TypeScript**
- **Tailwind CSS v4**
- **Leaflet** and **leaflet.markercluster** for imperative clustering of
  tens of thousands of points
- **Neon** (`@neondatabase/serverless`) as the source of truth for CBR
  transactions, accessed through a SELECT-only `web_readonly` role
- **Vercel** deployment at `sig.gabrielpantoja.cl`

## Architecture

The browser never connects directly to PostgreSQL. All database access goes
through server-side route handlers that query an explicit allowlist of
privacy-safe columns:

```text
Browser → /api/{points,stats,export,facets,hexbins} → Neon (web_readonly, SELECT)
Browser → /api/geocode → Nominatim/OSM (Chile-only address search, cached proxy)
Browser → /api/suelos/{export,identify} → CIREN (fixed, validated proxy)
Browser → /api/vegetacional/{export,identify} → CONAF (fixed, validated proxy)
Browser → /api/propiedades-rurales/{export,identify,feature,search} → SII/CIREN (fixed, validated proxy)
Browser → POST /api/analisis/predio → Neon PostGIS (capas.* + CBR points) + Copernicus DEM (parcel report)
```

The **parcel report** («Ficha del predio») takes a polygon drawn on the map,
pasted as UTM vertices, loaded from a KML or found by CIREN ROL, and returns
its comuna, urban limit and protected areas (official geometry loaded
unsimplified into the `capas` schema by `npm run data:load:postgis`), slope
by SAG class from Copernicus GLO-30 and nearby CBR comparables per land use.
The polygon is not stored.

Exports (`/api/export?format=csv|geojson`) are Excel-friendly CSV or GeoJSON
for QGIS. Filters are parameterised SQL (`src/lib/filters.ts`); full design
notes live in [`docs/`](./docs/).

**Public API.** The transaction data routes (`points`, `stats`, `facets`, `export`,
`hexbins`, `conservadores`, `dataset`) and `version`/`health` are described in
[`docs/openapi.yaml`](./docs/openapi.yaml) (OpenAPI 3.1), also served at
<https://sig.gabrielpantoja.cl/openapi.yaml>; scope, stability tiers and change
policy in [`docs/api-contrato.md`](./docs/api-contrato.md). Since **v1.0.0** the
contract is stable: an incompatible change only ships in a major version, with
`Deprecation`/`Sunset` headers for at least 90 days.
A contract test (`src/app/api/contrato.test.ts`) fails CI if a response drifts
from the specification. Scripts and tools (curl, Python, R, QGIS) only: browser
calls from other origins are refused in production.

## Data and privacy

Each point exposes `lat`, `lng`, `monto`, `anio`, `comuna`, `predio`,
`superficie`, `rol`, `destino`, `fechaEscritura`, `fechaInscripcion`, `fojas`,
`numero` and `conservador`.

- **`rol` is intentionally public**: it is the SII property identifier, not
  personal data under Chilean Law No. 19,628.
- **Never exposed:** `comprador`, `vendedor`, `rut`, `user_id`,
  `observaciones` — excluded at the query/handler level.
- Credentials stay server-side (`NEON_DATABASE_URL`); the client never
  connects to Neon.

## Data sources and licences

| Layer | Source | Licence / terms | Build or runtime path |
|---|---|---|---|
| CBR transactions | Compiled by the project from public records of the Internal Revenue Service (SII) and the Real Estate Registries (CBR). Required attribution (Spanish): *«Elaboración propia a partir de registros públicos del Servicio de Impuestos Internos (SII) y de los Conservadores de Bienes Raíces (CBR)»* | **CC BY-NC 4.0** (see [`LICENSE-DATA.md`](./LICENSE-DATA.md)); no commercial use without written permission; no names or RUT, in accordance with Chilean Law No. 19,628 | Neon Postgres through a read-only role |
| Value heat map ($/m²) | Derived from the CBR transactions: PostGIS hexagonal medians, interpolated client-side | Same as CBR transactions; market signal, **not an appraisal** | Derived layer, no ETL: `/api/hexbins` + `src/lib/heat-surface.ts` |
| Protected areas (RNAP) | [Ministry of the Environment — National Registry of Protected Areas](https://lineasdebasepublicas.mma.gob.cl/datos_abiertos/dataset/areas-protegidas), *Public Baselines* portal | **CC0 1.0** (public domain) | `npm run data:build:protected` (mapshaper ETL) |
| Urban boundaries (PRC) | MINVU — municipal regulatory plans | Confirm terms with MINVU; referential use | `npm run data:build:urban` |
| Municipal boundaries (DPA) | SUBDERE — 2023 Political-Administrative Division (geoportal.cl) | Chilean government open data | `npm run data:build:comunas` |
| National road network | MOP — Directorate of Roads (mapasvialidad.mop.gob.cl) | Confirm terms with MOP; referential use | `npm run data:build:red-vial` |
| Electrical transmission lines | Ministry of Energy — IDE Energía; CEN geometry | Institutional public coverage; no standard licence declared; attribution required | `npm run data:build:lineas-transmision` |
| Railway network | Library of the National Congress (BCN) — SIIT vector maps (2019 edition; 2016 activity status) | Free use with attribution to the BCN (listed as CC BY on datos.gob.cl); referential, not for geodetic work | `npm run data:build:red-ferroviaria` |
| Drainage network (rivers and streams) | DGA — Banco Nacional de Aguas (ArcGIS FeatureServer) | Chilean government open data; DGA attribution, see `src/lib/red-drenaje.ts` | `npm run data:build:red-drenaje` |
| Fruit-growing cadastre | CIREN-ODEPA through IDE Minagri | CIREN-ODEPA attribution; see `src/lib/catastro-fruticola.ts` | `npm run data:build:catastro-fruticola` |
| Vegetation resources | CONAF through SIT CONAF and IDE Minagri | CONAF attribution; review the official source terms in `src/lib/vegetacional.ts` | Remote dynamic layer: viewport PNG plus point `identify` requests |
| Agricultural soils | CIREN public ArcGIS service (esri.ciren.cl) | CIREN attribution; see `src/lib/suelos.ts` | Remote dynamic layer through a validated proxy (one PNG per viewport) |
| Rural properties (ROL) | CIREN `PROPIEDADES_RURALES` through IDE Minagri | CIREN attribution; referential parcels, they do not prove ownership or legal boundaries — see `src/lib/propiedades-rurales.ts` | Remote dynamic layer through a validated proxy (export, identify, search) |
| Bioclimate (mean temperature, annual precipitation) | [WorldClim 2.1](https://www.worldclim.org/data/worldclim21.html), 1970–2000 climatology at 2.5 arc-minutes | **CC BY 4.0**; the Fick & Hijmans (2017) citation is part of the attribution, see `src/lib/bioclima.ts` | `npm run data:build:bioclima` (static PNG overlay) |
| Wetlands | Ministry of the Environment — National Wetland Inventory and urban wetlands (Law 21,202), SIMBIO | **CC0** | Remote dynamic layer: `/api/humedales/*` |
| Zoning (PRC, PRI/PRM) | MINVU — Territorial Planning Instruments | No licence declared; referential use, the municipal certificate is authoritative | Remote dynamic layer: `/api/ipt/*`; `npm run data:build:ipt` (service index) |
| Relief (slope, aspect, hillshade) | Copernicus DEM GLO-30 | Free licence with mandatory notice, see `src/lib/relieve.ts` | Remote dynamic layer composed server-side: `/api/relieve/*` |
| Real Estate Registry offices | Project-maintained table, jurisdiction from DPA polygons | See `src/lib/conservadores.ts` | `/api/conservadores` |
| NDVI (Sentinel-2) | [Sentinel-2 L2A COGs](https://registry.opendata.aws/sentinel-2-l2a-cogs/) via Element 84 Earth Search / AWS Open Data | Copernicus open licence; *"Contains modified Copernicus Sentinel data"* attribution, see `src/lib/ndvi-visual.ts` | Remote dynamic layer: one PNG composed server-side per viewport (`/api/ndvi/export`, zoom ≥ 10) |

Static layers ship under `public/data/` (~62 MB) with a `*.meta.json`
provenance file and are rebuilt with `npm run data:build:<layer>`. Exact
attribution strings live in `src/lib/*.ts`.

> **Reading the layers correctly**
> - RNAP has 12 legal designations, each with its own legal framework — never a
>   single category.
> - Bioclimate is a 1970–2000 climatology interpolated from weather stations,
>   not a site measurement.
> - Transmission lines are referential centre-lines, not safety corridors,
>   easements or property encumbrances.

## Local development

```bash
cp .env.example .env.local   # set NEON_DATABASE_URL (web_readonly role)
npm install
npm run dev                  # http://localhost:3000
npm run lint && npm run typecheck   # before submitting a change
```

`NEON_DATABASE_URL` is server-side only: never prefix it with `NEXT_PUBLIC_`
and never commit `.env.local`.

## Roadmap and contributing

Planned layers and UX work are prioritised in
[`docs/roadmap.md`](./docs/roadmap.md); plans in progress live in
[`docs/planes/`](./docs/planes/). Contributions are welcome — read
[`CONTRIBUTING.md`](./CONTRIBUTING.md) and
[`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) first. Report security issues via
[`SECURITY.md`](./SECURITY.md), not a public issue.

## Licence

- **Source code:** [MIT](./LICENSE) © 2026 Gabriel Pantoja. MIT covers the
  code only, not the data.
- **Transaction dataset (the compilation served by the map, the API and the
  downloads):** [CC BY-NC 4.0](./LICENSE-DATA.md) © 2026 Gabriel Pantoja.
  Attribution is mandatory with the formula in the table below; commercial use
  needs written permission. Full conditions: <https://sig.gabrielpantoja.cl/terminos>.
- **Official data layers:** each keeps its own licence (table below). WorldClim 2.1 is
  CC BY 4.0 and must be cited as Fick & Hijmans (2017), *Int. J. Climatol.*
  37(12): 4302–4315.
- **Basemaps:** © OpenStreetMap contributors, Esri World Imagery or
  OpenTopoMap, per `src/lib/basemap.ts`.
