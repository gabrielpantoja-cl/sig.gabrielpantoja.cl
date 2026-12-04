# SERNAGEOMIN: peligros geológicos y remociones en masa

> Investigación de fuente, extraída del roadmap el 2026-12-04. Prioridad y estado: [roadmap](../roadmap.md).

- **Fuente**: SERNAGEOMIN vía portal geológico (no accesible durante
  este inventario; espejo histórico en `ideserver.sma.gob.cl`,
  mencionado en `fuentes-gis-chile.md:51`).
- **Qué agrega**: zonas de restricción de uso por riesgo geológico,
  relevant para peritaje en zonas cordilleranas y/o post-incendio.
- **Tipo**: **estática** si se obtiene shapefile consolidado, **dinámica
  remota** si solo se accede vía servicio.
- **Esfuerzo**: **L** — el endpoint directo está intermitente; hay
  que identificar el canal estable de descarga.
- **Hallazgo 2026-10-18**: la organización ArcGIS Online oficial
  «Sernageomin - SDNG» (`services1.arcgis.com/OyjvVdFTl5hfSdX3`, 208
  servicios) publica `Catálogo_de_eventos_de_RM_nacional`: **18.406 puntos** de
  remociones en masa 1762-2021 con tipo, detonante, fecha, precisión de la
  coordenada y enlace al informe. Son **eventos ocurridos, no zonas de
  peligro**: no hay una zonificación nacional de peligro, solo mapas
  regionales sueltos (`Mapa_de_Peligro_Geológico_de_Coquimbo_500_WFL1`,
  `Peligros_Geológicos_de_Flujos_Cuencas_Alta_Cordillera_WFL1`). Primera
  entrega posible: «eventos históricos de remoción en masa» como contexto,
  con la advertencia de que la ausencia de puntos no significa ausencia de
  peligro. No usar el ítem «Catastro de remociones en masa Sernageomin» de
  ArcGIS Online: es una copia subida por una cuenta
  universitaria, no la fuente oficial.
- **Riesgo**: si SERNAGEOMIN no ofrece canal masivo público, evaluar
  el **espejo SMA** (ya documentado) o posponer.
