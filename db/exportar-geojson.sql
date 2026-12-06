-- exportar-geojson.sql — el conjunto completo de /api/export?format=geojson.
--
-- Lo corre scripts/publicar-puntos.sh sobre la copia restaurada del respaldo,
-- igual que exportar-puntos.sql. Existe porque /api/export corta en 120.000
-- filas y el conjunto completo las supera (api-contrato.md, hallazgo 9).
--
-- CONTRATO: la misma FeatureCollection que /api/export?format=geojson (con su
-- miembro `fuente`): Point
-- [lng, lat] y en `properties` los otros 13 campos de `MapPoint`, con los mismos
-- nombres y tipos. NUNCA comprador, vendedor, rut, user_id ni observaciones
-- (Ley 19.628): cada columna se nombra explícitamente.
--
-- Salida: una sola línea, un objeto GeoJSON.

\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on

WITH r AS (
  SELECT lat, lng, monto, "montoUf", anio, comuna, predio,
         "superficieTerreno" AS superficie, rol, destino,
         fechaescritura::text AS "fechaEscritura",
         "fechaInscripcion"::text AS "fechaInscripcion",
         fojas, numero, "conservadorId",
         COALESCE(fechaescritura, "fechaInscripcion") AS orden_fecha
  FROM referenciales
  WHERE lat IS NOT NULL AND lng IS NOT NULL
)
SELECT json_build_object(
  'type', 'FeatureCollection',
  -- Igual que FUENTE_TRANSACCIONES (src/lib/fuente-datos.ts); un test lo exige.
  'fuente', 'Elaboración propia a partir de registros públicos del Servicio de Impuestos Internos (SII) y de los Conservadores de Bienes Raíces (CBR)',
  'features', COALESCE(
    json_agg(
      json_build_object(
        'type', 'Feature',
        'geometry', json_build_object(
          'type', 'Point',
          'coordinates', json_build_array(r.lng::float8, r.lat::float8)
        ),
        'properties', json_build_object(
          'monto', r.monto::float8,
          'montoUf', r."montoUf"::float8,
          'anio', r.anio::int,
          'comuna', r.comuna,
          'predio', r.predio,
          'superficie', r.superficie::float8,
          'rol', r.rol,
          'destino', r.destino,
          'fechaEscritura', r."fechaEscritura",
          'fechaInscripcion', r."fechaInscripcion",
          'fojas', r.fojas,
          'numero', r.numero::float8,
          'conservador', c.nombre
        )
      )
      ORDER BY r.orden_fecha DESC NULLS LAST, r.anio DESC NULLS LAST
    ),
    '[]'::json
  )
)
FROM r
LEFT JOIN conservadores c ON c.id = r."conservadorId";
