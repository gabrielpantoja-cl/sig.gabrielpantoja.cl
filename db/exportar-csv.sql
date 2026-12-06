-- exportar-csv.sql — el conjunto completo de /api/export?format=csv como un archivo.
--
-- Lo corre scripts/publicar-puntos.sh sobre la copia restaurada del respaldo,
-- igual que exportar-puntos.sql. Existe porque /api/export corta en 120.000
-- filas y el conjunto completo las supera (api-contrato.md, hallazgo 9).
--
-- CONTRATO: las mismas 15 columnas, nombres y orden que `COLUMNS` en
-- src/app/api/export/route.ts (= `MapPoint`); separador `;`, encabezado, vacío
-- para NULL, comillas solo cuando hacen falta. El BOM lo agrega el script.
-- NUNCA comprador, vendedor, rut, user_id ni observaciones (Ley 19.628): cada
-- columna se nombra explícitamente.

\set ON_ERROR_STOP on

COPY (
  SELECT r.lat AS "lat",
         r.lng AS "lng",
         r.monto AS "monto",
         r."montoUf" AS "montoUf",
         r.anio AS "anio",
         r.comuna AS "comuna",
         r.predio AS "predio",
         r."superficieTerreno" AS "superficie",
         r.rol AS "rol",
         r.destino AS "destino",
         r.fechaescritura::text AS "fechaEscritura",
         r."fechaInscripcion"::text AS "fechaInscripcion",
         r.fojas AS "fojas",
         r.numero AS "numero",
         c.nombre AS "conservador"
  FROM referenciales r
  LEFT JOIN conservadores c ON c.id = r."conservadorId"
  WHERE r.lat IS NOT NULL AND r.lng IS NOT NULL
  ORDER BY COALESCE(r.fechaescritura, r."fechaInscripcion") DESC NULLS LAST,
           r.anio DESC NULLS LAST
) TO STDOUT WITH (FORMAT csv, HEADER true, DELIMITER ';');
