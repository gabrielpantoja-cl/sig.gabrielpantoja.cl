# sig.gabrielpantoja.cl — Land GIS

An open-source web GIS for ecoinformatics and land appraisal in Chile. It maps
about 460,000 land transactions together with official layers on conservation,
water, vegetation, soils and planning.

**[Open the map](https://sig.gabrielpantoja.cl)** ·
[API](./docs/openapi.yaml) · [Data status](https://sig.gabrielpantoja.cl/estado) ·
[Changelog](./CHANGELOG.md)

![Dark-mode map of Valdivia and the Río Cruces wetland: Sentinel-2 NDVI, protected areas, rivers and land transactions, with the layer panel open](./docs/assets/sig-valdivia-ndvi.webp)

## What it does

- **Transactions:** filters, statistics, a $/m² heat map, and CSV or GeoJSON export.
- **Point query:** one click shows what the queryable active layers know about a place.
- **Your own KML/KMZ:** read in the browser, with lot numbers on the map; the file is never uploaded.
- **Parcel report:** area, slope, urban limit, protected areas and nearby comparables, with a PDF
  annex. The polygon is sent to the server for the calculation and is not stored.
- **Measuring, shareable links and PNG export** with scale, north arrow and sources.

## How it works

Next.js 16, React 19, TypeScript, Tailwind CSS v4 and Leaflet, deployed on Vercel. Transactions live in
Neon Postgres. The browser never connects to the database: it reads static files, or server routes that
query an explicit list of columns with a read-only role.

The public API is stable since v1.0.0 and meant for scripts and tools (curl, Python, R, QGIS); browser
calls from other origins are refused. See the [contract](./docs/api-contrato.md) and the
[design notes](./docs/design-notes.md).

## Privacy

- **Never exposed:** `comprador`, `vendedor`, `rut`, `user_id`, `observaciones`.
- **`rol` is intentionally public:** it is the SII property identifier, not personal data under Chilean
  Law No. 19,628.

## Data sources and licences

| Layer | Source | Licence / terms |
|---|---|---|
| Transactions and $/m² heat map | Compiled by the project from SII and CBR public records | [CC BY-NC 4.0](./LICENSE-DATA.md); commercial use needs written permission |
| Protected areas | [MMA — RNAP](https://lineasdebasepublicas.mma.gob.cl/datos_abiertos/dataset/areas-protegidas) | CC0 1.0 |
| Wetlands | MMA — National Wetland Inventory and urban wetlands | CC0 |
| NDVI | [Sentinel-2 L2A](https://registry.opendata.aws/sentinel-2-l2a-cogs/) via Element 84 / AWS | Copernicus; *"Contains modified Copernicus Sentinel data"* |
| Relief | Copernicus DEM GLO-30 | Free, with a mandatory notice (`src/lib/relieve.ts`) |
| Bioclimate | [WorldClim 2.1](https://www.worldclim.org/data/worldclim21.html), 1970–2000 | CC BY 4.0; cite Fick & Hijmans (2017), *Int. J. Climatol.* 37(12): 4302–4315 |
| Vegetation resources | CONAF | Attribution; review the source terms |
| Agricultural soils, rural properties (ROL) | CIREN | Attribution; parcels do not prove ownership or boundaries |
| Fruit-growing cadastre | CIREN-ODEPA | Attribution |
| Drainage network | DGA | Government open data; attribution |
| Municipal boundaries | SUBDERE — DPA 2023 | Government open data |
| Urban limits and zoning | MINVU | Confirm terms with MINVU; the municipal certificate is authoritative |
| Road network | MOP | Confirm terms with MOP; referential |
| Transmission lines | Ministry of Energy, CEN | No standard licence declared; attribution required |
| Railways | BCN — SIIT, 2019 edition | Free use with attribution; referential |
| SII parcel boundaries | SII map service | Referential; see `src/lib/sii-predios.ts` |
| Registry offices | Project table; jurisdiction from the DPA | See `src/lib/conservadores.ts` |
| Basemaps | OpenStreetMap, Esri World Imagery, OpenTopoMap | Each provider's own (`src/lib/basemap.ts`) |

Required attribution for the transactions, in Spanish: *«Elaboración propia a partir de registros públicos del Servicio de Impuestos Internos (SII) y de los Conservadores de Bienes Raíces (CBR)»*. Full conditions: <https://sig.gabrielpantoja.cl/terminos>.

> The heat map is a market signal, **not an appraisal**. Transmission lines and railways are
> centre-lines, not easements or safety corridors. Bioclimate is an interpolated climatology, not a
> site measurement.

## Local development

```bash
cp .env.example .env.local   # set NEON_DATABASE_URL (read-only role, server-side only)
npm install
npm run dev                  # http://localhost:3000
npm run lint && npm run typecheck && npm test
```

Without a database the transaction routes fail, but most other layers work. Never commit `.env.local`.
Static layers are rebuilt with `npm run data:build:<layer>`; each has a `*.meta.json` provenance file.

## Contributing

Read [CONTRIBUTING.md](./CONTRIBUTING.md) and the [Code of Conduct](./CODE_OF_CONDUCT.md); planned work
is in the [roadmap](./docs/roadmap.md). Report security issues through [SECURITY.md](./SECURITY.md),
not a public issue.

## Licence

The code is [MIT](./LICENSE) © 2026 Gabriel Pantoja. MIT does not cover the data: the transaction dataset
is [CC BY-NC 4.0](./LICENSE-DATA.md) and each official layer keeps its own licence.
