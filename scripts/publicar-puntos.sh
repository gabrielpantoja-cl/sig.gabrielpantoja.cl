#!/usr/bin/env bash
# publicar-puntos.sh — publica el conjunto de /api/points como archivo estático.
#
# Pensado para correr justo después de restaurar la copia diaria del respaldo,
# contra esa copia local (nunca contra una base en línea: el objetivo es que la
# carga del mapa sin filtros no gaste cuota de transferencia de ninguna base).
#
#   PUNTOS_PSQL   comando psql que llega a la copia, p. ej.
#                 "docker exec -i <contenedor> psql -U postgres -d postgres"
#   PUNTOS_DEST   destino rclone del bucket PÚBLICO de puntos, p. ej. "remoto:bucket/sig"
#                 (un bucket solo para esto; nunca el de los respaldos)
#   PUNTOS_DESCARGAS  opcional: 1 publica también las descargas completas (2 y 3).
#                 En pausa: sin esta variable no se generan ni se anuncian
#   PUNTOS_MIN    opcional: mínimo de filas aceptable (por defecto 90 % del
#                 manifiesto vigente) — una copia rota no reemplaza a la buena
#
# Publica, en este orden:
#   1. points-<token>.json.gz             el mapa (mismo contrato que /api/points)
#   2. referenciales-<token>.csv.gz       descarga completa (= /api/export csv)
#   3. referenciales-<token>.geojson.gz   descarga completa (= /api/export geojson)
#   4. manifest.json                      cuáles son los vigentes (Cache-Control 5 min)
# 1–3 son inmutables (Cache-Control 1 año) y van con Content-Encoding gzip: el
# navegador los descomprime solo. 2 y 3 existen porque /api/export corta en
# 120.000 filas y el conjunto completo las supera (api-contrato.md, hallazgo 9);
# si alguno falla, el manifiesto se publica sin él y el mapa no se entera.
# El nombre lleva el token del conjunto: un archivo nunca cambia de contenido,
# así que una versión nunca se mezcla con otra y un deploy no vacía nada.
#
# Requiere: bash, gzip, rclone y el psql de PUNTOS_PSQL. Sin jq ni Node.
# El host corre una COPIA REVISADA de este script y de los cuatro SQL
# (token, puntos, csv, geojson), no este checkout: un cambio aquí se lleva allá.
set -euo pipefail

: "${PUNTOS_PSQL:?falta PUNTOS_PSQL}"
: "${PUNTOS_DEST:?falta PUNTOS_DEST}"

DIR="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

psql_file() { $PUNTOS_PSQL -X -q < "$1"; }

token="$(psql_file "$DIR/db/token-puntos.sql" | tr -d '[:space:]')"
if ! [[ "$token" =~ ^[0-9]+\.[0-9]+$ ]]; then
  echo "token inválido: '$token'" >&2
  exit 1
fi
filas="${token%%.*}"

# Guarda contra una copia rota: no publicar si trae muchas menos filas que el
# manifiesto vigente (mismo criterio que la restauración diaria).
if [[ -z "${PUNTOS_MIN:-}" ]]; then
  previo="$(rclone cat "$PUNTOS_DEST/manifest.json" 2>/dev/null | sed -n 's/.*"count":\([0-9]*\).*/\1/p' || true)"
  PUNTOS_MIN=$(( ${previo:-0} * 9 / 10 ))
fi
if (( filas < PUNTOS_MIN )); then
  echo "la copia trae $filas filas, menos que el mínimo $PUNTOS_MIN: no se publica" >&2
  exit 2
fi

# ya_publicado <nombre>: el objeto existe en el bucket (el conjunto no cambió).
ya_publicado() { rclone lsf "$PUNTOS_DEST/$1" 2>/dev/null | grep -q .; }

# subir <archivo local sin comprimir> <nombre remoto .gz> <Content-Type> [Content-Disposition]
# Los `|| return 1` son explícitos: llamada desde un `if`, bash no aplica `set -e` adentro.
subir() {
  local origen="$1" nombre="$2" tipo="$3" disp="${4:-}"
  gzip -9 -n -c "$origen" > "$TMP/$nombre" || return 1
  local cabeceras=(
    --header-upload "Content-Type: $tipo"
    --header-upload "Content-Encoding: gzip"
    --header-upload "Cache-Control: public, max-age=31536000, immutable"
  )
  [[ -n "$disp" ]] && cabeceras+=(--header-upload "Content-Disposition: $disp")
  rclone copyto "$TMP/$nombre" "$PUNTOS_DEST/$nombre" "${cabeceras[@]}" || return 1
  echo "publicado: $nombre ($(wc -c < "$origen" | tr -d '[:space:]') bytes sin comprimir, $(wc -c < "$TMP/$nombre" | tr -d '[:space:]') gzip)"
}

archivo="points-$token.json.gz"
if ya_publicado "$archivo"; then
  echo "ya publicado: $archivo (sin cambios en el conjunto)"
else
  psql_file "$DIR/db/exportar-puntos.sql" > "$TMP/points.json"
  bytes="$(wc -c < "$TMP/points.json" | tr -d '[:space:]')"
  # Sanidad mínima: un arreglo JSON, no vacío, del tamaño esperable.
  primer="$(head -c 1 "$TMP/points.json")"
  if [[ "$primer" != "[" ]] || (( bytes < filas * 50 )); then
    echo "exportación inesperada ($bytes bytes para $filas filas)" >&2
    exit 1
  fi
  subir "$TMP/points.json" "$archivo" "application/json" || exit 1
fi

if [[ -z "${bytes:-}" ]]; then
  bytes="$(rclone cat "$PUNTOS_DEST/manifest.json" 2>/dev/null | sed -n 's/.*"bytes":\([0-9]*\).*/\1/p' || true)"
  bytes="${bytes:-0}"
fi

# Descargas completas. Un fallo aquí no detiene el mapa: el manifiesto sale sin
# la descarga que falló y la interfaz vuelve a /api/export.
csv=""; geojson=""
if [[ "${PUNTOS_DESCARGAS:-0}" == 1 ]]; then
csv="referenciales-$token.csv.gz"
if ! ya_publicado "$csv"; then
  {
    printf '\xEF\xBB\xBF'   # BOM: Excel en español lo abre como UTF-8, igual que /api/export
    psql_file "$DIR/db/exportar-csv.sql"
  } > "$TMP/referenciales.csv" || true
  lineas="$(wc -l < "$TMP/referenciales.csv" | tr -d '[:space:]')"
  encabezado="$(head -n 1 "$TMP/referenciales.csv")"
  # Encabezado + al menos una línea por fila (un texto con saltos suma más, nunca menos).
  if [[ "$encabezado" == *"lat;lng;monto;montoUf;"*";conservador" ]] && (( lineas >= filas + 1 )); then
    subir "$TMP/referenciales.csv" "$csv" "text/csv; charset=utf-8" \
      'attachment; filename="referenciales.csv"' || { echo "no se pudo subir $csv" >&2; csv=""; }
  else
    echo "CSV inesperado ($lineas líneas para $filas filas): no se publica" >&2
    csv=""
  fi
fi

geojson="referenciales-$token.geojson.gz"
if ! ya_publicado "$geojson"; then
  psql_file "$DIR/db/exportar-geojson.sql" > "$TMP/referenciales.geojson" || true
  gbytes="$(wc -c < "$TMP/referenciales.geojson" | tr -d '[:space:]')"
  if [[ "$(head -c 29 "$TMP/referenciales.geojson")" == '{"type" : "FeatureCollection"' ]] && (( gbytes >= filas * 100 )); then
    subir "$TMP/referenciales.geojson" "$geojson" "application/geo+json; charset=utf-8" \
      'attachment; filename="referenciales.geojson"' || { echo "no se pudo subir $geojson" >&2; geojson=""; }
  else
    echo "GeoJSON inesperado ($gbytes bytes para $filas filas): no se publica" >&2
    geojson=""
  fi
fi
fi   # PUNTOS_DESCARGAS

# El manifiesto va al final: si algo falló antes, sigue apuntando al anterior.
# `csv` y `geojson` solo aparecen si el archivo está publicado.
extra=""
[[ -n "$csv" ]] && extra+=",\"csv\":\"$csv\""
[[ -n "$geojson" ]] && extra+=",\"geojson\":\"$geojson\""
printf '{"version":1,"token":"%s","count":%s,"file":"%s","bytes":%s,"generatedAt":"%s"%s}\n' \
  "$token" "$filas" "$archivo" "$bytes" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$extra" > "$TMP/manifest.json"
rclone copyto "$TMP/manifest.json" "$PUNTOS_DEST/manifest.json" \
  --header-upload "Content-Type: application/json" \
  --header-upload "Cache-Control: public, max-age=300"
echo "manifest.json → $archivo${csv:+, $csv}${geojson:+, $geojson}"

# Limpieza: versiones de más de 14 días, nunca las vigentes. Con --filter el orden
# es explícito (el primero que calza gana); mezclar --include y --exclude lo deja
# indeterminado y rclone lo advierte (visto en la primera corrida, 2026-11-13).
rclone delete "$PUNTOS_DEST" --filter "- $archivo" --filter "- manifest.json" \
  --filter "- referenciales-$token.*" \
  --filter "+ points-*.json.gz" --filter "+ referenciales-*.gz" --filter "- **" --min-age 14d
