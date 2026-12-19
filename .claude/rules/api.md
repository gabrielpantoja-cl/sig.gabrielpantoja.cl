---
paths:
  - "src/app/api/**"
  - "src/app/estado/**"
  - "src/proxy.ts"
  - "src/hooks/useCbrData.ts"
  - "src/lib/{neon,security,filters,filtros-cliente,types,dataset,cbr-*,estado,estado-server,analytics*,fuente-datos,version}.ts"
  - "docs/openapi.yaml"
  - "src/app/openapi.yaml"
  - "docs/api-contrato.md"
---

# API pública: invariantes fáciles de romper

Antes de editar o revisar aquí, carga la skill `api-pii-review` (PII, SQL,
`enforce()`, claves de caché). Para un segundo par de ojos, delega al
subagente `revisor-api`.

- Since 1.0.0 the `/api/*` contract is frozen: an incompatible change ships only in a MAYOR, after 90 days of `Deprecation`/`Sunset` headers ([`docs/api-contrato.md`](../../docs/api-contrato.md) § 5).
- A 429 is OUR rate limit (60 req/min/IP, `enforce()`), never reported as the agency being down.
- `/api/version` is the only route that skips `enforce()` and must stay `no-store`.
- The CBR data routes are keyed by the dataset token: `useCbrData` resolves `/api/dataset` FIRST and attaches `?ds=<token>` to points, stats, facets and hexbins. Without it the CDN serves the pre-load copy for up to a day while any filter shows the new data — the bug that made the map look like it hid the old years. The param is `ds`, never `v` (`v` is the permalink viewport).
- `/estado`, `/api/health` and `/api/estado/grilla` must never query Neon: a monitor polling every few minutes would keep its compute awake and burn the transfer quota.
- Analytics is privacy-first: closed event catalog in `src/lib/analytics-events.ts`, props carry field NAMES only — never filter values or user text.
- Before touching `/api/stats` or `StatsFields`, read [`docs/estadisticas.md`](../../docs/estadisticas.md).
