# Contrato público de `/api/*` — inventario (camino a 1.0.0)

Estado: **inventario 2026-12-06; hallazgos 2–5, OpenAPI y test de contrato en v0.8.0; hallazgo 9 resuelto con archivo estático**. Todavía nada está congelado.
`1.0.0` llega cuando este documento deje de decir «propuesta», exista la
especificación OpenAPI y un test de contrato la proteja (ver § Qué falta).
La política de qué mueve cada número está en `src/lib/version.ts`.

Se inventariaron las 29 rutas de `src/app/api/` y el `proxy.ts`. Las
comprobaciones mecánicas de la skill `api-pii-review` salen limpias: ninguna
columna con datos personales, ningún `SELECT *` sobre tablas, ninguna
credencial `NEXT_PUBLIC_`, y solo `/api/version` y `/api/analytics` omiten
`enforce()` (a propósito).

## 1. Clasificación propuesta

| Nivel | Qué promete | Rutas |
|---|---|---|
| **A — Datos CBR (contrato 1.0)** | Forma estable; cambio incompatible = MAYOR y aviso previo | `points`, `stats`, `facets`, `export`, `hexbins`, `conservadores`, `dataset` |
| **B — Operación** | Estable para monitores; sin garantía para terceros | `version`, `health` |
| **C — Proxies de capas** | **Internas**, pueden cambiar entre MENORES; existen para la interfaz | `humedales/*`, `suelos/*`, `vegetacional/*`, `propiedades-rurales/*`, `ipt/*`, `sii-predios/export`, `ndvi/export`, `relieve/*`, `geocode` |
| **D — Interno** | Fuera del contrato | `analytics` (POST, siempre 204), `analisis/predio` (POST, ficha del predio), `estado/grilla` (solo la página `/estado`) |

Además del nivel A hay una **segunda superficie pública**: los archivos
estáticos diarios en `NEXT_PUBLIC_PUNTOS_URL` (`https://datos.gabrielpantoja.cl/sig/`):
`manifest.json`, `points-<token>.json.gz` (= `/api/points` sin filtros) y
`referenciales-<token>.{csv,geojson}.gz` (= `/api/export` sin filtros ni tope).
Su contrato es el mismo `MapPoint`, protegido por `points-snapshot.test.ts`.

## 2. Nivel A en detalle

Todas: `GET`, sujetas a `enforce()` (60 pet/min/IP), CORS con `OPTIONS` → 204.
Filtros comunes (de `buildFilters`, `src/lib/filters.ts`): `comuna`, `anio_min`,
`anio_max`, `fecha_desde`, `fecha_hasta`, `monto_min`, `monto_max`, `uf_min`,
`uf_max`, `sup_min`, `sup_max`, `destinos` (lista), `predio` y `rol` (texto,
máx. 100 caracteres). Parámetro `ds` = token del conjunto, **solo clave de
caché**, nunca toca el SQL.

| Ruta | Parámetros propios | Respuesta | Caché CDN | Límite |
|---|---|---|---|---|
| `/api/points` | `part`, `parts` (≤16) | **arreglo** de `MapPoint` (15 campos); cabecera `X-Total-Bytes` | 1 h + SWR 1 d | 120.000 filas |
| `/api/stats` | — | objeto plano con 17 claves en snake_case (`count`, `avg`, `mediana`, `precio_m2`, `uf_m2_mediana`…) | 1 h + SWR 1 d | — |
| `/api/facets` | — | `{ comunas[], minAnio, maxAnio, anios{}, destinos{}, minMonto, maxMonto }` | 1 h | — |
| `/api/export` | `format=csv\|geojson` (def. csv) | archivo adjunto (CSV con BOM y `;`, o GeoJSON) | sin `Cache-Control` | 120.000 filas |
| `/api/hexbins` | `bbox` (≤40°), `destino` (A–Z), `unidad`, `min_n`, `z` | `FeatureCollection` de puntos + miembros extra (`edge_m`, `destino`, `unidad`, `min_n`, `cells`, `points`) | 1 h + SWR 1 d | `HEXBIN_MAX_CELLS` |
| `/api/conservadores` | — | arreglo de `Conservador` (incluye teléfono, correo y sitio web **institucionales**) | 1 d + SWR 7 d | — |
| `/api/dataset` | — | `{ token, count, updated }` | 30 s | — |

Errores: 400 (`hexbins`), 403 (origen no permitido en producción), 429
(+ `Retry-After`) y 500, todos con `{ error: { code, message, service, operation } }`;
`message` es genérico, sin parámetros ni filas. `points` y `export` añaden la
cabecera `X-Truncated`.

## 3. Hallazgos

Cada uno es un cambio incompatible si se corrige después de la 1.0.0. En `0.x`
corregirlos es gratis.

| # | Hallazgo | Estado |
|---|---|---|
| 1 | Uso desde otros orígenes: en producción `enforce()` responde 403 a un `Origin` ajeno y CORS solo autoriza `sig.gabrielpantoja.cl` y `gabrielpantoja.cl` | **Abierto — decide Gabriel.** Hoy la API sirve a scripts (sin `Origin`) y no a páginas de terceros. Abrir CORS después es compatible; cerrarlo no. Por eso no bloquea la 1.0.0 |
| 2 | Nombres mezclados | **Congelado y documentado.** Parámetros en `snake_case` (salvo `destinos`); campos de punto en `camelCase` (`MapPoint`, `facets`); agregados en `snake_case` (`stats`, propiedades de `hexbins`). Renombrar `stats` costaría un cambio de UI sin beneficio claro |
| 3 | `export` no igualaba a `points` | **Resuelto v0.8.0.** CSV y GeoJSON llevan los mismos 15 campos y nombres que `MapPoint` (`fechaEscritura` en camelCase; antes `fechaescritura`). Un test lo exige |
| 4 | Dos formas de error | **Resuelto v0.8.0.** Todo error del nivel A es `{ error: { code, message, service, operation } }` con `code` ∈ `BAD_REQUEST`, `FORBIDDEN`, `RATE_LIMITED`, `INTERNAL` (`apiError` en `security.ts`) |
| 5 | Truncado silencioso | **Resuelto v0.8.0.** `points` y `export` responden `X-Truncated: true\|false` (expuesta por CORS) cuando el resultado supera 120.000 filas |
| 6 | El roadmap #2 puede mover el contrato | **Abierto — decide Gabriel.** Si los filtros y estadísticas pasan al navegador, `stats`, `facets` y los filtros de `points` podrían salir del contrato. Mientras no se decida, siguen en el nivel A |
| 7 | Límite 60/min por IP, en memoria y por instancia | Se documenta como «mejor esfuerzo»; separar cupos es el roadmap #4 y es compatible |
| 8 | Semántica de `ds` y de la caché | Documentar en el OpenAPI: `ds` solo cambia la clave de caché; con `s-maxage` una respuesta puede ir hasta 1 h (más SWR) por detrás de `dataset` |
| 9 | El conjunto completo (215.402 filas, 2026-12-06) supera el tope de 120.000 de `points` y `export`, y exportar sin filtros entregaba un archivo incompleto sin avisar | **Resuelto.** El conjunto completo se publica a diario como archivo estático (`referenciales-<token>.{csv,geojson}.gz`, nombrado en `manifest.json`), igual que los puntos; sin filtros, el botón de exportar lo usa. Si no está publicado, la interfaz avisa que la descarga trae las 120.000 más recientes. `export` conserva su tope |

## 4. Nivel C: qué sí hay que tocar

Aunque sean internas, hay que decir que lo son: una cabecera `X-SIG-Stability:
internal` o, al menos, esta tabla en la especificación. Sus parámetros son los
de ArcGIS validados por `src/lib/*-proxy.ts` (`bbox`, `width`, `height`,
`layers`, coordenadas) y su caché va de `no-store` a 7 días. No se prometen.

## 5. Política de cambios (propuesta, rige desde la 1.0.0)

- **Compatible** (MENOR o PARCHE): agregar una ruta, un parámetro opcional, un
  campo a una respuesta, una cabecera o un valor de `code`; abrir CORS;
  subir un límite. Los clientes deben ignorar campos desconocidos.
- **Incompatible** (MAYOR): quitar o renombrar una ruta, un parámetro o un
  campo; cambiar un tipo, una unidad o el significado de un valor; hacer
  obligatorio un parámetro; bajar un límite (120.000 filas, 60 pet/min).
- **Aviso:** un cambio incompatible se anuncia en `CHANGELOG.md` y, desde que
  se publique la versión previa, la ruta o el campo afectado responde con
  `Deprecation` y `Sunset` durante al menos 90 días antes de salir.
- **Excepciones:** correcciones de seguridad o de privacidad (datos personales)
  pueden salir sin plazo. Las rutas de nivel C y D no están cubiertas.
- **Dónde se verifica:** `docs/openapi.yaml` es la fuente; `contrato.test.ts`
  falla en CI si una respuesta se aparta de ella. Cambiar el contrato = editar
  el YAML, el test y el `CHANGELOG.md` en el mismo commit.

## 6. Qué falta para la 1.0.0

Hecho: inventario, hallazgos 2–5 y 9, especificación OpenAPI (niveles A y B), test
de contrato en CI, política de cambios (sección 5) y enlace desde el README.

Falta:

1. **Decidir los hallazgos 1 y 6** (CORS para terceros; si `stats`, `facets` y
   los filtros de `points` siguen como API pública tras el roadmap #2).
2. **Confirmar la política de § 5** (90 días de aviso, qué es incompatible).
3. **Publicar la especificación para terceros** (hoy vive en el repositorio;
   opcional: servirla en `/api-docs` o en `/openapi.yaml`).
4. **Etiquetar `v1.0.0`:** subir `version.ts` y `package.json`, anotar el
   `CHANGELOG.md` y dejar de decir «propuesta» en este documento.
