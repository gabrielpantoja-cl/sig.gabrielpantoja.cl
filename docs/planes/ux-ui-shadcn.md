# Rediseño UX/UI con shadcn/ui (planificado 2026-12-06)

> Plan en curso. Al terminar cada fase se resume en
> [design-notes](../design-notes.md) y se recorta de aquí; al terminar todo, se borra.

**Objetivo.** Que el SIG se sienta como una herramienta profesional de un perito
(QGIS / Google Earth Pro en el navegador), coherente de punta a punta y con
identidad propia, sin perder lo que ya funciona: mapa primero, catálogo con
miniaturas reales, carga retro, privacidad y el presupuesto de peticiones.

**Herramientas.** El MCP de shadcn (`.mcp.json`) para buscar, ver y agregar
componentes del registro `@shadcn`; Context7 para la documentación vigente de
shadcn, Radix y Tailwind v4 antes de escribir código; Playwright para capturas
antes y después de cada fase y para el recorrido de accesibilidad. Estado de
partida: `badge`, `card` y `separator` instalados (commit `6fdaf08`), con uso
solo en la ficha del predio.

---

## 1. Diagnóstico (inspección 2026-12-06, `localhost:3000`, 1440×900 y 390×844)

Lo que ya está bien y **no se toca**: el catálogo monocromo con miniaturas
reales (`design-notes` § Layer catalogue), el dock de 320 px que estrecha el
mapa en vez de taparlo, el drawer inferior en móvil, el cargador retro y las
leyendas en «Capas activas».

Hallazgos, de mayor a menor impacto:

| # | Hallazgo | Evidencia |
|---|---|---|
| H1 | **La tipografía cargada no se usa.** `layout.tsx` carga Geist y Geist Mono, pero `globals.css` fija `body { font-family: Arial }` y nada aplica `font-sans`. Todo el sitio se ve en Arial. | `src/app/globals.css`, `src/app/layout.tsx` |
| H2 | **El color de marca está repetido a mano.** `hsl(153_28%_35%)` aparece 40 veces y hay 165 opacidades sueltas `black/…`/`white/…`. Cambiar la paleta hoy significa editar decenas de archivos. | `grep -ro "hsl(153_28%_35%)" src` |
| H3 | **Sin escala de z-index.** 11 valores arbitrarios (`z-[600]` … `z-[2000]`). Los popovers, tooltips y sheets de Radix se montan en un *portal* en `body`: sin escala, quedarán debajo de los panes de Leaflet o de los drawers. | `grep -roh "z-\[[0-9]*\]" src` |
| H4 | **Los grupos del catálogo hablan como código.** «Capas temáticas estáticas» y «Capas dinámicas remotas» describen cómo se sirve la capa, no qué es. El usuario busca por tema (suelo, agua, normativa, clima). | Captura del panel |
| H5 | **El contador «Activas (0)» engaña.** Con «Transacciones CBR» encendida, la pestaña dice 0, porque solo cuenta capas temáticas. | Captura del panel |
| H6 | **Objetivos táctiles chicos.** Casillas nativas de ~16 px y botón de detalles de 24 px. La [auditoría 2026-08](../historico/auditoria-ux-2026-08.md) ya pidió 48 dp. | Captura móvil |
| H7 | **Los subtítulos se cortan sin forma de leerlos** («SUBDERE · comunas y regi…», «Mediana de $/m² por destino…»). | Captura del panel |
| H8 | **Error de hidratación en desarrollo** («A tree hydrated but some attributes… didn't match»). No es de diseño, pero hay que resolverlo antes de agregar componentes Radix, que generan ids en el servidor y el cliente. | Consola de Playwright |
| H9 | **`AGENTS.md` dice «`dark:` class-based»**, pero no hay `@custom-variant dark` y `globals.css` usa `prefers-color-scheme`. En Tailwind v4 `dark:` sigue al sistema. Hay que corregir la documentación o la configuración. | `AGENTS.md`, `globals.css` |
| H10 | Pestañas, buscador, slider de opacidad y botones del panel están hechos a mano, cada uno con su propio foco, borde y radio. | `LayerSidebar.tsx`, `LayersControl.tsx` |

---

## 2. Principios de diseño (la vara para decidir)

1. **El mapa es el protagonista.** La interfaz se viste de neutro; el color vive
   en las capas, las miniaturas y las leyendas (ya es regla del catálogo).
2. **Herramienta de oficio, no landing.** Densidad de información alta y
   legible: números en Geist Mono tabular, unidades siempre visibles, fuente y
   fecha de cada dato a un clic.
3. **Una sola identidad.** Verde suelo (`153 28% 35%`) como único acento, el
   cargador retro como firma, tipografía Geist y radios y sombras de un solo
   juego de tokens.
4. **Honestidad del dato.** Avisos de licencia, «no reemplaza el CIP» y
   «referencial» con el mismo componente (`Alert`), nunca escondidos.
5. **Nada de lo nuevo rompe una invariante de `AGENTS.md`.** Dock sin
   animación de ancho, una sola consulta por clic (`usePointQuery`), sin WMS
   en tiles, permalink con `replaceState`.

---

## 3. Fases

Cada fase se entrega sola, con su versión (PARCHE si es solo estilo; MENOR si
cambia una capacidad visible) y su línea en `CHANGELOG.md`.

### Fase 0 — Cimientos (PARCHE)

Sin esto, cada componente nuevo agrega deuda. No cambia nada visible salvo la
tipografía.

1. **Tokens reales en `globals.css`**, según la guía de theming de shadcn para
   Tailwind v4 (consultada vía Context7): variables en `:root` y en el bloque
   oscuro (`--background`, `--foreground`, `--card`, `--popover`, `--primary`
   = verde suelo, `--muted`, `--accent`, `--destructive`, `--border`,
   `--input`, `--ring`, `--radius`) expuestas con `@theme inline`. Reemplaza
   los `color-mix` provisorios del commit `6fdaf08`. Agregar `--warning` para
   los avisos referenciales y `--chart-1..5` alineados con las rampas
   existentes **sin duplicarlas** (las rampas siguen en sus JSON).
2. **Tipografía**: quitar `font-family: Arial` y aplicar `font-sans` en
   `<body>`; `font-mono tabular-nums` para cifras (monto, UF, ha, m², %).
3. **Escala de z-index** como tokens (`--z-map-controls`, `--z-panel`,
   `--z-drawer`, `--z-popover`, `--z-toast`, `--z-modal`) por encima de los
   panes de Leaflet (400–700) y documentada en `design-notes`. Migrar los 11
   valores sueltos.
4. **Reemplazo mecánico** de `hsl(153_28%_35%)` → `primary` y de
   `black/x`/`white/x` → `border`, `muted`, `accent` (con `dark:` donde haga
   falta). Un commit por carpeta; captura antes y después.
5. **Modo oscuro**: decidir y documentar (H9). Recomendado: mantener
   `prefers-color-scheme` (no hay selector de tema en la UI) y corregir
   `AGENTS.md`. Si más adelante se agrega un selector, entonces
   `@custom-variant dark (&:where(.dark, .dark *))`.
6. **Resolver el error de hidratación (H8)** antes de la Fase 1.
7. `src/components/ui/*` con punto y coma y comillas del repo (el CLI genera
   sin punto y coma: correr el formato o corregir a mano; **regla dura**).

**Hecho cuando:** `grep` de `hsl(153_28%_35%)` en `src` devuelve 0, la
tipografía es Geist, las capturas claro/oscuro no muestran regresiones y
lint/typecheck/test/build pasan.

### Fase 1 — Panel de capas (MENOR)

Componentes del registro (verificados con el MCP): `tabs`, `input-group`,
`checkbox`, `collapsible`, `slider`, `tooltip`, `badge`, `button`, `empty`,
`drawer` (móvil). Comando: `npx shadcn@latest add @shadcn/tabs
@shadcn/input-group @shadcn/checkbox @shadcn/collapsible @shadcn/slider
@shadcn/tooltip @shadcn/button @shadcn/empty @shadcn/drawer`.

Antes de editar: leer `design-notes` § Layer catalogue, el comentario de
`LayerSidebar` (ids únicos, dock sin animación) y la skill
`leaflet-canvas-sync` si se toca `MapView`.

1. **Cabecera y búsqueda**: `InputGroup` con ícono de lupa, botón para limpiar
   y la línea de resultados como `aria-live`. Atajo `/` para enfocar
   (mostrado con `kbd`).
2. **Pestañas**: `Tabs` de Radix en vez de las pestañas a mano. Radix genera
   los ids y el `aria-controls`: verificar con axe que sigue habiendo un solo
   juego de ids (el motivo por el que hoy el panel no se duplica entre
   escritorio y móvil).
3. **Contador honesto (H5)**: «Activas» cuenta **todas** las capas encendidas,
   CBR incluida, con `Badge`. El contador del botón cerrado usa el mismo
   número.
4. **Grupos por tema (H4)**: reordenar `LAYER_CATALOG` en grupos que nombran
   el territorio, no el transporte (ids reales de `layer-catalog.ts`):
   *Mercado de suelo* (`points`, `conservadores`, `hexbins`) · *Normativa*
   (`urbanLimit`, `zonificacionPrc`, `zonificacionPri`, `protected`,
   `lineasTransmision`) · *Territorio y predios* (`comunas`, `redVial`,
   `siiPredios`, `propiedadesRurales`) · *Agua y vegetación* (`redDrenaje`,
   `humedales`, `vegetacional`, `ndviVisual`) · *Suelo, relieve y cultivos*
   (`suelos`, `relieve`, `catastroFruticola`) · *Clima* (`bioclima`). Hoy
   cada `<LayerGroupHeader id=…>` está fijo en el JSX de `LayersControl`:
   reagrupar exige mover esos bloques, conviene hacerlo junto con partir el
   archivo (roadmap, deuda #5). Cada grupo plegable
   (`Collapsible`), con su conteo de activas y estado recordado en
   `localStorage` (con `try/catch`). **Los ids de capa no cambian**: permalink,
   analítica y miniaturas dependen de ellos.
5. **Fila de capa**: `Checkbox` de shadcn con área táctil de 44–48 px (la
   etiqueta entera ya es clicable; agrandar padding en móvil), `Tooltip` con
   el subtítulo completo al pasar o enfocar (H7) y `Collapsible` para los
   detalles en vez del `useState` + botón a mano. La miniatura y el anillo
   verde de capa activa se mantienen.
6. **Acciones por capa** (cubre un pendiente del roadmap): menú `⋯`
   (`dropdown-menu`) con «Acercar a la capa», «Ficha de metadatos» (fuente,
   fecha del `*.meta.json`, licencia) y «Descargar» solo para capas con
   licencia abierta.
7. **Opacidad**: `Slider` de Radix con el % en Geist Mono. Mantener el
   comportamiento actual de «solo relleno».
8. **Estado vacío**: `Empty` para «ninguna capa coincide» y para «activa una
   capa temática».
9. **Móvil**: `Drawer` (vaul) con asa de arrastre y dos alturas (40 % y 85 %)
   en lugar del drawer fijo de 70 vh. **Escritorio sin cambios de
   comportamiento**: el dock sigue sin animar su ancho.
10. **Reordenar capas** (pendiente del roadmap) queda fuera de esta fase:
    requiere cambiar el orden de los panes de Leaflet. Plan propio.

**Riesgos:**

- Los portales de Radix (Tooltip, DropdownMenu) deben quedar sobre el mapa:
  depende de la escala de la Fase 0.
- Si `vaul` captura gestos dentro del drawer, la lista no se puede desplazar.
  Probar en un teléfono real.
- Peso del paquete: `radix-ui` es un monopaquete. Medir el JS de la ruta `/`
  antes y después (`next build`) y aceptar como máximo unos +25 KB gzip.
- La exportación PNG (`map-export.ts`) no captura la interfaz, así que no
  debería verse afectada. Verificar igual con la skill `map-export`.

**Hecho cuando:** el recorrido de Playwright (abrir panel → buscar «agua» →
encender humedales → opacidad 50 % → pestaña Activas → cerrar) funciona solo
con teclado, axe no reporta errores nuevos en 1440 y 390 px, el permalink
reproduce las mismas capas y los eventos de analítica no cambian de nombre ni
de props.

### Fase 2 — Barra superior y controles del mapa (MENOR)

1. **Geocoder** → `Command` dentro de `Popover`: cierra el pendiente «patrón
   combobox del geocoder y un solo geocoder en el DOM». Resultados de Nominatim
   con navegación por flechas y `Enter`.
2. **Buscar / Filtros / Estadísticas** → un `ButtonGroup` con `Popover` en
   escritorio y `Sheet` inferior en móvil. Los filtros activos se ven como
   `Badge` removibles bajo la barra (pendiente del roadmap: «filtros activos
   visibles»).
3. **Mapa base** → `Popover` con las miniaturas actuales y `ToggleGroup`. Sin
   CARTO ni Stadia (invariante). La preferencia se sigue leyendo con
   `useSyncExternalStore`.
4. **Avisos** (actualización disponible, errores de capas remotas, cuota de 429
   propia) → `sonner` con un solo lugar en pantalla. El 429 dice «límite de
   este sitio», nunca «el servicio está caído».
5. **Herramientas de medir y ubicar** → `Button` de ícono con `Tooltip` y su
   atajo en `kbd`.
6. **Borde inferior en móvil** (pendiente de la auditoría): repartir la escala,
   el mapa base, la atribución y los FAB sin que choquen.

### Fase 3 — Ficha del predio e «¿Qué hay aquí?» (PARCHE o MENOR)

1. **Ficha** → `Card` con encabezado fijo (superficie, comuna y botón de
   exportar), `Tabs` para *Normativa · Entorno · Relieve · Mercado* y `Table`
   para los comparables, con cifras alineadas a la derecha y en Geist Mono.
2. **Avisos obligatorios** («no reemplaza el CIP», licencia Copernicus,
   «referencial») → `Alert` con variante `warning`. Mismo texto que hoy: solo
   cambia el contenedor.
3. **Estados**: `Skeleton` mientras el geoproceso corre y `Badge` por
   sección (`ok` / `sin capa` / `error`) en vez de párrafos.
4. **«¿Qué hay aquí?»** (`usePointQuery.ts`, un solo manejador) → mismo
   lenguaje visual que la ficha: secciones colapsables por capa y botón
   «copiar coordenadas».

### Fase 4 — Identidad memorable (PARCHE)

Lo que hace que alguien recuerde el sitio, sin gastar en ornamento:

1. **Firma retro coherente**: el cargador ASCII ya es distintivo. Extender el
   mismo lenguaje (mono, mayúsculas espaciadas, barras de bloques) a los
   estados de carga de capas remotas y al encabezado «SIG DE SUELO · DATOS
   ABIERTOS». En ningún otro lugar.
2. **Paleta tierra**: verde suelo como acento, neutros cálidos (no gris
   azulado), oscuro con fondo casi negro verdoso. Validar el contraste AA de
   cada par de tokens con un script (fondo/texto, primario/texto primario,
   `muted-foreground` sobre `card`).
3. **Microinteracciones mínimas**: transición de 150 ms en hover y foco,
   `prefers-reduced-motion` respetado, sin animar nada que dispare un
   `invalidateSize`.
4. **`og:image`** generada desde el mapa con la misma tipografía (pendiente
   del roadmap) y página `/estado` con `Card`, `Badge` y `Table` del mismo
   sistema.

---

## 4. Forma de trabajar cada fase

1. Captura de Playwright **antes** (1440×900 y 390×844, claro y oscuro) en
   `.playwright-mcp/` (ignorado por git).
2. Context7 para la API del componente (`/websites/ui_shadcn` y Radix) y
   MCP de shadcn: `view_items_in_registries` para el código y
   `get_item_examples_from_registries` para los ejemplos.
3. Agregar con el CLI y revisar el diff: el CLI ya importó `cn` desde un
   paquete npm equivocado (commit `6fdaf08`) y no pone punto y coma.
4. `get_audit_checklist` del MCP de shadcn, más lint, typecheck, test y build.
5. Captura **después**, recorrido con teclado y axe; adjuntar ambas capturas en
   el commit o PR.
6. Resumir la decisión en `design-notes.md` y recortar la fase de este plan.

## 5. Fuera de alcance

- Cambiar Leaflet por MapLibre u otra librería de mapas.
- Reescribir `LayersControl.tsx` (1.880 líneas) en un solo paso. Partirlo es
  deuda propia del roadmap (#5); este plan lo facilita, porque cada fila y
  leyenda pasa a componentes de `ui/`, pero no lo exige.
- Basemaps con API key (CARTO o Stadia) y cualquier dato nuevo expuesto.
