# Contrato público de `/api/*`

Estado: **vigente desde la v1.0.0**. La especificación es
[`docs/openapi.yaml`](./openapi.yaml), publicada en
<https://sig.gabrielpantoja.cl/openapi.yaml>; `src/app/api/contrato.test.ts`
falla en CI si una respuesta se aparta de ella. Este documento explica qué
cubre el contrato, cómo se llegó a él (§ 3) y cómo puede cambiar (§ 5). La
política de qué mueve cada número está en `src/lib/version.ts`.

Se inventariaron las 29 rutas de `src/app/api/` y el `proxy.ts`. Las
comprobaciones mecánicas de la skill `api-pii-review` salen limpias: ninguna
columna con datos personales, ningún `SELECT *` sobre tablas, ninguna
credencial `NEXT_PUBLIC_`, y solo `/api/version` y `/api/analytics` omiten
`enforce()` (a propósito).

## 1. Clasificación

| Nivel | Qué promete | Rutas |
|---|---|---|
| **A — Datos de compraventas (contrato 1.0)** | Forma estable; cambio incompatible = MAYOR, con aviso de 90 días (§ 5) | `points`, `stats`, `facets`, `export`, `hexbins`, `conservadores`, `dataset` |
| **B — Operación** | Estable para monitores; sin garantía para terceros | `version`, `health`, y el documento `/openapi.yaml` |
| **C — Proxies de capas** | **Internas**, pueden cambiar entre MENORES; existen para la interfaz | `humedales/*`, `suelos/*`, `vegetacional/*`, `propiedades-rurales/*`, `ipt/*`, `sii-predios/export`, `ndvi/export`, `relieve/*`, `geocode` |
| **D — Interno** | Fuera del contrato | `analytics` (POST, siempre 204), `analisis/predio` (POST, ficha del predio), `estado/grilla` (solo la página `/estado`) |

Además del nivel A hay una **segunda superficie pública**: los archivos
estáticos diarios en `NEXT_PUBLIC_PUNTOS_URL` (`https://datos.gabrielpantoja.cl/sig/`):
`manifest.json`, `points-<token>.json.gz` (= `/api/points` sin filtros) y
`referenciales-<token>.{csv,geojson}.gz` (= `/api/export` sin filtros ni tope; **en pausa** junto con `/api/export`,
`manifest.json` sale sin `csv` ni `geojson`).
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
| `/api/stats/destinos` | — | `{ grupos[] }`: un grupo por destino y por ubicación en edificio, con sus conteos y medianas | 1 h + SWR 1 d | — |
| `/api/facets` | — | `{ comunas[], minAnio, maxAnio, anios{}, destinos{}, minMonto, maxMonto }` | 1 h | — |
| `/api/export` | `format=csv\|geojson` (def. csv) | archivo adjunto (CSV con BOM y `;`, o GeoJSON) | sin `Cache-Control` | 120.000 filas |
| `/api/hexbins` | `bbox` (≤40°), `destino` (A–Z), `unidad`, `min_n`, `z` | `FeatureCollection` de puntos + miembros extra (`edge_m`, `destino`, `unidad`, `min_n`, `cells`, `points`) | 1 h + SWR 1 d | `HEXBIN_MAX_CELLS` |
| `/api/conservadores` | — | arreglo de `Conservador` (incluye teléfono, correo y sitio web **institucionales**) | 1 d + SWR 7 d | — |
| `/api/dataset` | — | `{ token, count, updated }` | 30 s | — |

Errores: 400 (`hexbins`), 403 (origen no permitido en producción), 429
(+ `Retry-After`) y 500, todos con `{ error: { code, message, service, operation } }`;
`message` es genérico, sin parámetros ni filas. `points` y `export` añaden la
cabecera `X-Truncated`.

**`/api/export` en pausa (2026-12-24).** Por la excepción de privacidad de § 5,
responde 503 `UNAVAILABLE` y la interfaz no ofrece la descarga mientras se
define la anonimización del archivo. Interruptor: `src/lib/descargas.ts`. La
forma de la respuesta 200 sigue en el contrato y en sus tests.

## 3. Hallazgos

Cada uno es un cambio incompatible si se corrige después de la 1.0.0. En `0.x`
corregirlos es gratis.

| # | Hallazgo | Estado |
|---|---|---|
| 1 | Uso desde otros orígenes: en producción `enforce()` responde 403 a un `Origin` ajeno y CORS solo autoriza `sig.gabrielpantoja.cl` y `gabrielpantoja.cl` | **Cerrado para la 1.0.0:** se mantiene así. La API sirve a scripts y servidores (sin `Origin`), no a páginas de terceros. Abrir CORS más adelante sería un cambio compatible (MENOR) |
| 2 | Nombres mezclados | **Congelado y documentado.** Parámetros en `snake_case` (salvo `destinos`); campos de punto en `camelCase` (`MapPoint`, `facets`); agregados en `snake_case` (`stats`, propiedades de `hexbins`). Renombrar `stats` costaría un cambio de UI sin beneficio claro |
| 3 | `export` no igualaba a `points` | **Resuelto v0.8.0.** CSV y GeoJSON llevan los mismos 15 campos y nombres que `MapPoint` (`fechaEscritura` en camelCase; antes `fechaescritura`). Un test lo exige |
| 4 | Dos formas de error | **Resuelto v0.8.0.** Todo error del nivel A es `{ error: { code, message, service, operation } }` con `code` ∈ `BAD_REQUEST`, `FORBIDDEN`, `RATE_LIMITED`, `INTERNAL` (`apiError` en `security.ts`) |
| 5 | Truncado silencioso | **Resuelto v0.8.0.** `points` y `export` responden `X-Truncated: true\|false` (expuesta por CORS) cuando el resultado supera 120.000 filas |
| 6 | El roadmap #2 (filtros en el navegador) podía mover el contrato | **Cerrado para la 1.0.0:** `stats`, `facets` y los filtros de `points` siguen en el nivel A aunque la interfaz deje de usarlos. Retirarlos sería un cambio MAYOR con el aviso de § 5 |
| 7 | Límite 60/min por IP, en memoria y por instancia | **Documentado** en el OpenAPI como «mejor esfuerzo». Separar cupos (roadmap #4) es compatible; bajar el límite no |
| 8 | Semántica de `ds` y de la caché | **Documentado** en el OpenAPI: `ds` solo cambia la clave de caché; con `s-maxage` una respuesta puede ir hasta 1 h (más `stale-while-revalidate`) por detrás de `dataset` |
| 9 | El conjunto completo (215.402 filas, 2026-12-06) supera el tope de 120.000 de `points` y `export`, y exportar sin filtros entregaba un archivo incompleto sin avisar | **Resuelto.** El conjunto completo se publica a diario como archivo estático (`referenciales-<token>.{csv,geojson}.gz`, nombrado en `manifest.json`), igual que los puntos; sin filtros, el botón de exportar lo usa. Si no está publicado, la interfaz avisa que la descarga trae las 120.000 más recientes. `export` conserva su tope |

## 4. Nivel C

Son internas, y la especificación lo dice: el OpenAPI solo describe los
niveles A y B y nombra estas rutas como fuera del contrato. Sus parámetros son los
de ArcGIS validados por `src/lib/*-proxy.ts` (`bbox`, `width`, `height`,
`layers`, coordenadas) y su caché va de `no-store` a 7 días. No se prometen.

## 5. Política de cambios (rige desde la 1.0.0)

- **Compatible** (MENOR o PARCHE): agregar una ruta, un parámetro opcional, un
  campo a una respuesta, una cabecera o un valor de `code`; abrir CORS;
  subir un límite. Los clientes deben ignorar campos desconocidos.
- **Incompatible** (MAYOR): quitar o renombrar una ruta, un parámetro o un
  campo; cambiar un tipo, una unidad o el significado de un valor; hacer
  obligatorio un parámetro; bajar un límite (120.000 filas, 60 pet/min).
- **Aviso de 90 días:** un cambio incompatible se anuncia en `CHANGELOG.md`
  y, desde la versión que lo anuncia, la ruta afectada (o la que entrega el
  parámetro o campo afectado) responde con las cabeceras `Deprecation` (RFC
  9745) y `Sunset` (RFC 8594) durante **al menos 90 días** antes de retirarlo.
  El retiro sale en una versión MAYOR.
- **Excepciones:** correcciones de seguridad o de privacidad (datos personales)
  pueden salir sin plazo. Las rutas de nivel C y D no están cubiertas.
- **Licencia y atribución, también estables:** los datos de compraventas
  (API y descargas) se publican bajo **CC BY-NC 4.0** (`LICENSE-DATA.md`), con
  la fórmula de atribución de `src/lib/fuente-datos.ts`. El campo `fuente` de
  `/api/dataset` y del GeoJSON de `/api/export`, y las cabeceras `Link`
  (`rel="terms-of-service"`) y `X-Attribution` de `/api/export`, son parte del
  contrato: quitarlos o cambiar la licencia por una más restrictiva es un
  cambio MAYOR con el mismo aviso. Las condiciones de uso están en
  <https://sig.gabrielpantoja.cl/terminos>.
- **Dónde se verifica:** `docs/openapi.yaml` es la fuente; `contrato.test.ts`
  falla en CI si una respuesta se aparta de ella. Cambiar el contrato = editar
  el YAML, el test y el `CHANGELOG.md` en el mismo commit.

## 6. Cómo se llegó a la 1.0.0

- **v0.8.0:** inventario, hallazgos 2–5, especificación OpenAPI (niveles A y
  B), test de contrato en CI y política de cambios.
- **v0.9.0:** hallazgo 9 (descarga completa como archivo estático diario),
  fórmula de atribución, campos `fuente`, `/terminos` y licencia CC BY-NC 4.0
  de los datos.
- **v1.0.0:** hallazgos 1 y 6 cerrados, política de § 5 vigente (90 días con
  `Deprecation`/`Sunset`) y especificación publicada en `/openapi.yaml`.
