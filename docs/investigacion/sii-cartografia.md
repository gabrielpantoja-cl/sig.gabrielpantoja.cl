# SII: cartografía predial

> Investigación de fuente, extraída del roadmap el 2026-12-04. Prioridad y estado: [roadmap](../roadmap.md).

**Estado al 2026-11-08:** no hay una capa de polígonos prediales usable.

- **SII — Deslindes prediales:** el servicio de mapas del SII no admite acceso
  anónimo, así que no sirve como capa pública. La capa sigue registrada en el
  catálogo, el permalink (`sii_predios`), `LayersControl` y `MapView`, pero
  responde con error (banner rojo) al activarla.
- **CIREN `propiedades_rurales`** (capa dinámica remota, `IDEMINAGRI/PROPIEDADES_RURALES`,
  14 subcapas regionales): sigue en producción, pero es frágil — a ratos se cae
  y está desactualizada según región.
- **Uso previsto si aparece una fuente abierta:** validar el destino SII del
  predio y enlazar desde el popup a la consulta oficial del SII
  (<https://www.sii.cl/>), sin exponer el avalúo.
- **Esfuerzo:** **L**, mientras no exista una fuente vectorial pública.
