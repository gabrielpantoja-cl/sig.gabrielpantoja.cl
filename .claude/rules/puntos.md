---
paths:
  - "db/**"
  - "scripts/publicar-puntos.sh"
  - "src/lib/points-snapshot.ts"
  - "src/lib/types.ts"
  - "src/lib/transacciones-*.ts"
  - "src/app/api/points/**"
  - "src/app/api/export/**"
  - "docs/teselas-transacciones.md"
---

# Archivo estático de puntos y exportes: invariantes fáciles de romper

- The unfiltered map load reads the static points file FIRST (`src/lib/points-snapshot.ts`) and falls back to `/api/points` only if it fails — never the other way round, or the database quota is spent anyway.
- `db/exportar-puntos.sql` must return exactly the `/api/points` columns (`MapPoint` in `src/lib/types.ts`), and `db/exportar-{csv,geojson}.sql` exactly the `/api/export` ones; change them together (a test enforces it).
- The publishing host runs a reviewed copy of `db/exportar-puntos.sql`, `db/token-puntos.sql` and `scripts/publicar-puntos.sh`, not this repo: when any of them, the `/api/points` columns or `MapPoint` change, that copy must be updated too (location in `AGENTS.local.md`, outside the public repo).
- The `.pmtiles` contract with the publisher (`grupos` z4–11, `alta` z12–14) is in [`docs/teselas-transacciones.md`](../../docs/teselas-transacciones.md).
- Never SELECT `comprador`, `vendedor`, `rut`, `user_id` or `observaciones` (Ley 19.628): every query lists its columns explicitly.
