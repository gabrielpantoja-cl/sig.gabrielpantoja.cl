# Derechos de aprovechamiento de aguas (DGA)

> Investigación de fuente, extraída del roadmap el 2026-12-04. Prioridad y estado: [roadmap](../roadmap.md).

> **Status: 2026-10-05** — La **red de drenaje DGA** (ríos + esteros, ~35,5k
> tramos) ya está en producción. Sigue en investigación el resto del contexto
> hídrico (glaciares SNIA, cuencas como polígono); `scripts/build-derechos-agua.mjs`
> es todavía un stub. Los derechos individuales quedan como link-outs.
>
> **Hallazgo 2026-10-18**: SÍ hay canal
> masivo de derechos. `rest-sit.mop.gob.cl/arcgis/rest/services/SNIA/SNIA_DerechoAprovechamiento/MapServer/0`
> responde con **76.488 puntos** (consuntivo/no consuntivo, permanente/eventual,
> superficial/subterránea, caudal en l/s, cuenca, resolución, «Resuelta /
> En trámite»; `maxRecordCount` 60.000). Tres trampas verificadas:
> (1) trae **`NombreSolicitante`** (es su campo de despliegue): es PII y va
> fuera por allowlist, como en `humedales-proxy.ts`; (2) la `FechaResolucion`
> más reciente es **2021-10-30** y el último ingreso 2021-10-05, pese a que
> el servicio dice actualizarse a diario: **no contiene derechos posteriores a
> la Ley 21.435**, así que no sirve para distinguir derechos antiguos de
> concesiones temporales de 30 años; (3) las coordenadas vienen en **tres
> datums** (`DatumLalo` 1956 / 1969 / 1984): hay que convertir PSAD56 y SAD69
> a WGS84 antes de dibujar (ver «Investigación y datos abiertos» › conversión de datum). Licencia no
> declarada («para alimentar el visor de la página WEB de DGA»): servirla
> como capa remota por proxy, no redistribuirla como archivo.

- **Fuente**: Catastro Público de Aguas, 12 registros públicos
  disponibles en <https://dga.mop.gob.cl/servicios-de-informacion/catastro-publico-de-aguas/>,
  visualizadores nacionales:
  - Visualizador Hidrométrico Nacional: <https://vipnet.mop.gob.cl/>
  - Hidrolínea: <https://snia.mop.gob.cl/sat/site/informes/mapas/mapas.xhtml>
  - Estadística Hidrométrica: <https://mapas2.mop.gob.cl/>
  - Inventario Público de Glaciares: <https://snia.mop.gob.cl/observatorio/>
- **Qué agrega**:
  - **Para tasación rural**: el derecho de agua es tanto o más decisivo que el suelo mismo.
    Visualizar puntos de captación, derechos consuntivos/no consuntivos, permanentes/eventuales,
    y el estado de la cuenca.
  - **Para ecoinformática**: los glaciares son indicadores clave de cambio climático;
    la red hidrográfica es la columna vertebral del análisis de conectividad y ciclo
    de agua; las cuencas permiten análisis hidrológico integrado.
- **Tipo de capa esperada**: **mixta** — los *registros de derechos individuales* se
  consultan por expediente y probablemente no hay endpoint masivo; lo que sí existe
  público es **glaciares** (SNIA, formato WFS) y **red hidrográfica nacional**
  (probablemente en geoportal.cl). Tratar esa primera entrega como "contexto hídrico"
  (glaciares, cauces DGA, cuencas) y dejar el query por expediente a un link-out del popup.
- **Esfuerzo**: **L** — evaluar primero qué de DGA está realmente servido como WFS
  masivo y qué no.
- **Riesgo**: cada registro de derechos es un expediente (PDF + shapefile individual);
  abrirlos y consolidar es un proyecto en sí mismo. Reencuadrar la Fase 2.2 como
  *"capa de contexto hídrico (glaciares + red de drenaje)"* y dejar la integración
  de expedientes individuales para una fase posterior si el valor lo justifica.
