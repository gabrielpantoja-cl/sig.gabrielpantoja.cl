/**
 * Export del mapa visible a PNG.
 *
 * Hoja de ruta de la rasterización (tres pistas separadas):
 *
 *  1. **Tiles + vectores** — Implementación propia (NO usamos leaflet-image:
 *     v0.4.0 tira `Cannot read properties of undefined (reading 'match')` en
 *     `addCacheString` cuando `layer.getTileUrl()` devuelve un valor no-string
 *     para tiles en el borde del mundo, y eso rompe la cadena de `d3-queue`
 *     dejando el callback pendiente — el botón quedaba en "Generando PNG…" para
 *     siempre).
 *
 *     Para los tiles: recorremos `map.eachLayer` y por cada `L.TileLayer`
 *     bajamos los tiles del viewport a un `<canvas>` propio vía `Image()`. Si
 *     la URL falla, el tile se descarta individualmente (`Promise.allSettled`),
 *     el export sigue.
 *
 *     Para los vectores: con `preferCanvas: true` (configurado en MapView),
 *     Leaflet crea un `L.Canvas` renderer con su propio `<canvas>` dentro de
 *     `.leaflet-overlay-pane`. **Esa** canvas es la que contiene los GeoJSON
 *     (áreas protegidas, PRC, DPA, red caminera, drenaje, catastro frutícola,
 *     polígonos KML del usuario). La buscamos con `querySelector('canvas')` y
 *     la copiamos al canvas maestro vía `getBoundingClientRect` para
 *     respetar el offset que Leaflet aplica por paneo y zoom-animation. La
 *     `_pathRoot` que usaba el viejo Leaflet (0.x) NO existe en 1.9.x.
 *
 *  2. **Pines CBR** — `MarkerClusterGroup` con `divIcon` no se rasteriza en
 *     canvas ni en `imageOverlay`, así que se compositea encima con
 *     `getAllChildMarkers()` + `getVisibleParent()` del cluster: cada marker
 *     hijo se reduce a su nodo visible, y se pinta con primitivas del canvas
 *     (sprite SVG para pines sueltos, anillo proporcional sin texto para los
 *     clústeres). La ventana visible del mapa con un 10% de buffer evita
 *     pintar lo que queda fuera.
 *
 *  3. **Marco** — encima de todo: brújula estilo cartográfico en la esquina
 *     superior derecha (tick marks de 30°, aguja roja al norte tipo N, sans-
 *     serif limpio para la letra 'N'), barra de escala en la inferior
 *     izquierda (mismo algoritmo de ground resolution que `L.Control.Scale`),
 *     y strip de atribución abajo con las capas activas y OpenStreetMap como
 *     base obligatoria.
 *
 * El producto final se descarga como `sig-suelo-{YYYY-MM-DD-HHMM}.png` con
 * `canvas.toBlob()` + anchor click. Un `Promise.race` con timeout garantiza
 * que si algo se cuelga a mitad de captura, el botón se libere en vez de
 * quedar para siempre como "Generando PNG…".
 */
import { etiquetaFont } from '@/lib/kml-etiquetas';
import L from 'leaflet';
import 'leaflet.markercluster';
import { NDVI_VISUAL_ATTRIBUTION } from '@/lib/ndvi-visual';
import { FUENTE_TRANSACCIONES } from '@/lib/fuente-datos';
import { cbrPinSvg, paintCbrRing } from '@/lib/cbr-points';
import { formatoEscala } from '@/lib/medicion';
import { FallbackTileLayer, type TileSource } from '@/lib/tile-fallback';
import {
  BASEMAP_FILTER,
  basemapFilterKey,
  getBasemap,
  prefersDark,
  DEFAULT_BASEMAP_ID,
  type BasemapId,
} from '@/lib/basemap';

/** Tiempo máximo total para la captura del mapa antes de abortar y devolver
 *  un canvas parcial. Mantiene al usuario fuera del limbo si una red lenta,
 *  CORS roto o un tile problemático atora la exportación. */
const EXPORT_TIMEOUT_MS = 8000;

/* ---------- Atribuciones (resumen de cada capa activa + base OSM) ---------- */

// La atribución del mapa base sale del catálogo (`lib/basemap.ts`): cambia
// con el fondo elegido en el selector, y cada proveedor tiene su propia
// exigencia de licencia (ODbL para OSM, CC-BY-SA para OpenTopoMap, la
// fórmula de Esri para la ortoimagen). «Sin fondo» no acredita a nadie
// porque no se dibuja ningún tile de terceros.
const ATTRIBUTION_PROTECTED = 'MMA · Registro Nacional de Áreas Protegidas · CC0';
const ATTRIBUTION_URBAN = 'MINVU · IPT · geoide.minvu.cl';
const ATTRIBUTION_COMUNAS = 'SUBDERE · División Político-Administrativa 2023';
const ATTRIBUTION_RED_VIAL = 'MOP · Dirección de Vialidad';
const ATTRIBUTION_RED_DRENAJE = 'DGA · Banco Nacional de Aguas';
const ATTRIBUTION_LINEAS_TRANSMISION = 'Ministerio de Energía · IDE Energía · CEN';
const ATTRIBUTION_RED_FERROVIARIA = 'Biblioteca del Congreso Nacional · SIIT · Red ferroviaria';
const ATTRIBUTION_SUELOS = 'CIREN · Estudios Agrológicos';
const ATTRIBUTION_CATASTRO = 'CIREN-ODEPA · Catastro Frutícola';
const ATTRIBUTION_VEGETACIONAL = 'CONAF · Catastro de Recursos Vegetacionales';
const ATTRIBUTION_PROPIEDADES_RURALES = 'CIREN · Propiedades rurales';
const ATTRIBUTION_HUMEDALES = 'MMA · Inventario Nacional de Humedales y Humedales Urbanos (Ley 21.202) · CC0';
const ATTRIBUTION_HEXBINS = `Mapa de calor: ${FUENTE_TRANSACCIONES}`;
const ATTRIBUTION_TRANSACCIONES = `Compraventas: ${FUENTE_TRANSACCIONES}`;

/* ---------- Captura base (tiles + vectores), propia ---------- */

/**
 * Itera `map.eachLayer` y por cada `L.TileLayer` descarga los tiles visibles
 * vía `Image()` con `crossOrigin='anonymous'` para no contaminar el canvas
 * con CORS, y los dibuja al canvas maestro en su posición de pixel exacta.
 * Las excepciones (red caída, URL inválida, tile sin CORS) se descartan
 * individualmente: el export sigue con los tiles que sí cargaron.
 */
async function drawTileLayersToCanvas(
  map: L.Map,
  ctx: CanvasRenderingContext2D,
  basemap: BasemapId,
): Promise<void> {
  const size = map.getSize();
  const pxBounds = map.getPixelBounds() as L.Bounds;
  const zoom = map.getZoom();

  const tileTasks: Promise<void>[] = [];

  map.eachLayer((layer) => {
    if (!(layer instanceof L.TileLayer)) return;
    // `tileSize` viene tipado como `number | Point` en @types/leaflet; en la
    // práctica OSM es siempre `number`, pero defendemos por si alguien enchufa
    // un `L.GridLayer` con un Point.
    const rawTileSize = layer.options.tileSize;
    const tileSize: number = typeof rawTileSize === 'number' ? rawTileSize : 256;
    const maxZoom = layer.options.maxZoom ?? 19;
    const minZoom = layer.options.minZoom ?? 0;
    if (zoom > maxZoom || zoom < minZoom) return;

    // Cuadrante de tiles que cubren el viewport en coordenadas de tile.
    const tileBounds = L.bounds(
      // `_floor` y `_pathRoot` / `_adjustTilePoint` son API privada de Leaflet
      // pero estable: la usan leaflet-image y todos los plugins de raster.
      // TS no los expone para no atar a un detalle de implementación, pero
      // los necesitamos para hacer lo mismo sin reimplementar el cálculo.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (pxBounds.min as any).divideBy(tileSize)._floor(),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (pxBounds.max as any).divideBy(tileSize)._floor(),
    );

    for (let y = (tileBounds.min as L.Point).y; y <= (tileBounds.max as L.Point).y; y++) {
      for (let x = (tileBounds.min as L.Point).x; x <= (tileBounds.max as L.Point).x; x++) {
        const original = new L.Point(x, y);
        const adjusted = original.clone();
        // OSM usa wrapX=true (longitude wrap), pero `_adjustTilePoint` puede
        // mutar coords fuera de rango a una URL válida. leaflet-image confiaba
        // ciegamente en el resultado; aquí defendemos con try/catch + cast al
        // método privado de Leaflet (estable en runtime).
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if (typeof (layer as any)._adjustTilePoint === 'function') {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (layer as any)._adjustTilePoint(adjusted);
          } catch {
            continue;
          }
        }
        if (adjusted.y < 0) continue;

        let url: string;
        try {
          // `getTileUrl` espera `L.Coords = { x, y, z }`; en runtime solo
          // necesita x e y (z lo lee Leaflet internamente desde `getZoom`),
          // así que casteamos a ese contrato.
          const raw = layer.getTileUrl(adjusted as unknown as L.Coords);
          if (typeof raw !== 'string' || raw.length === 0) continue;
          url = addCacheString(raw);
        } catch {
          continue;
        }

        // Posición en el canvas maestro: (x*tileSize - pxBounds.min.x,
        // y*tileSize - pxBounds.min.y). Reescrito a mano porque `scaleBy` y
        // `subtract` de `L.Point` están sobrecargadas en @types/leaflet y los
        // casts a `any` colapsan la inferencia de los argumentos.
        const pMin = pxBounds.min!;
        const tilePos = new L.Point(
          original.x * tileSize - pMin.x,
          original.y * tileSize - pMin.y,
        );

        // Ortoimagen con respaldo: las mismas fuentes que en pantalla (el
        // tile y luego sus padres ampliados), para que el PNG no salga con
        // huecos donde el mapa muestra la imagen del nivel anterior.
        if (layer instanceof FallbackTileLayer) {
          const fuentes = layer
            .sourcesFor({ x: adjusted.x, y: adjusted.y, z: zoom } as L.Coords)
            .map((f) => ({ ...f, url: addCacheString(layer.sourceUrl(f)) }));
          tileTasks.push(loadAndDrawTileFallback(fuentes, tilePos, tileSize, ctx, size));
          continue;
        }
        tileTasks.push(loadAndDrawTile(url, tilePos, tileSize, ctx, size));
      }
    }
  });

  // El mapa en pantalla puede neutralizar los tiles con un filtro CSS sobre
  // `.leaflet-tile-pane` (ver lib/basemap.ts). El canvas no hereda ese filtro,
  // así que se replica con `ctx.filter` — misma gramática — durante el dibujo
  // de los tiles y se resetea después, para que los vectores que se compositan
  // encima conserven su color real. El filtro depende del mapa base elegido:
  // solo el lienzo neutro se filtra; el callejero, el satélite y el
  // topográfico se exportan con sus colores reales.
  const previousFilter = ctx.filter;
  ctx.filter = BASEMAP_FILTER[basemapFilterKey(basemap, prefersDark())];
  try {
    // `allSettled` para que un fallo individual no cancele el resto.
    await Promise.allSettled(tileTasks);
  } finally {
    ctx.filter = previousFilter;
  }
}

function loadAndDrawTile(
  url: string,
  tilePos: L.Point,
  tileSize: number,
  ctx: CanvasRenderingContext2D,
  canvasSize: L.Point,
): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        ctx.drawImage(
          img,
          Math.floor(tilePos.x),
          Math.floor(tilePos.y),
          tileSize,
          tileSize,
        );
      } catch {
        // tile OK pero drawImage falló (¿canvas tainted?): descartar.
      }
      resolve();
    };
    img.onerror = () => resolve();
    // Caps en cero = tamaño 0, descartable
    if (canvasSize.x === 0 || canvasSize.y === 0) resolve();
    img.src = url;
  });
}

/** Como `loadAndDrawTile`, pero prueba cada fuente en orden y dibuja solo
 *  el cuadrante del padre que corresponde, ampliado al tamaño del tile. */
async function loadAndDrawTileFallback(
  fuentes: (TileSource & { url: string })[],
  tilePos: L.Point,
  tileSize: number,
  ctx: CanvasRenderingContext2D,
  canvasSize: L.Point,
): Promise<void> {
  if (canvasSize.x === 0 || canvasSize.y === 0) return;
  for (const f of fuentes) {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const i = new Image();
      i.crossOrigin = 'anonymous';
      i.onload = () => resolve(i);
      i.onerror = () => resolve(null);
      i.src = f.url;
    });
    if (!img) continue;
    try {
      ctx.drawImage(
        img,
        f.cropX, f.cropY, f.cropSize, f.cropSize,
        Math.floor(tilePos.x), Math.floor(tilePos.y), tileSize, tileSize,
      );
    } catch {
      // canvas tainted: descartar este tile.
    }
    return;
  }
}

/**
 * Equivalente casero del `addCacheString` de leaflet-image: agrega un query
 * param de cache-busting para que el `<img>` no se sirva del cache del
 * navegador con una versión stale. Solo se aplica a URLs no-data y no-mapbox.
 * Devuelve la URL sin tocar si no es válida.
 */
function addCacheString(url: string): string {
  if (url.startsWith('data:') || url.includes('mapbox.com/styles/v1')) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}ts=${Date.now()}`;
}

/** El orden DOM es el apilado real de Leaflet, incluido el canvas vectorial.
 * Decodificamos en paralelo, pero pintamos secuencialmente: la latencia de una
 * imagen nunca debe decidir qué capa queda encima. */
async function drawOverlayPaneToCanvas(
  map: L.Map,
  ctx: CanvasRenderingContext2D,
): Promise<void> {
  const pane = map.getPanes().overlayPane;
  const containerRect = map.getContainer().getBoundingClientRect();
  const elements = Array.from(pane.children)
    .filter((element): element is HTMLImageElement | HTMLCanvasElement =>
      element instanceof HTMLImageElement || element instanceof HTMLCanvasElement)
    .map((element) => {
      const style = getComputedStyle(element);
      const alpha = Number.parseFloat(style.opacity);
      return { element, rect: element.getBoundingClientRect(),
        alpha: Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 1,
        hidden: style.visibility === 'hidden' || style.display === 'none' };
    });
  await Promise.allSettled(elements.map(({ element, alpha, hidden }) =>
    !hidden && alpha > 0 && element instanceof HTMLImageElement && element.decode
      ? element.decode() : Promise.resolve()));
  for (const { element, rect, alpha, hidden } of elements) {
    if (hidden || alpha === 0 || rect.width === 0 || rect.height === 0) continue;
    if (element instanceof HTMLImageElement) {
      if (!element.complete || !element.naturalWidth) continue;
      const url = new URL(element.currentSrc || element.src, window.location.href);
      if (url.origin !== window.location.origin && url.protocol !== 'data:' &&
          url.protocol !== 'blob:' && element.crossOrigin == null) {
        throw new Error('No se puede exportar una capa remota sin permiso CORS.');
      }
    } else if (!element.width || !element.height) continue;
    ctx.save();
    try {
      ctx.globalAlpha = alpha;
      ctx.drawImage(element, rect.left - containerRect.left, rect.top - containerRect.top, rect.width, rect.height);
    } finally {
      ctx.restore();
    }
  }
}

/** Crea un canvas maestro del tamaño del map y le pinta tiles + vectores. */
async function captureBaseCanvas(
  map: L.Map,
  basemap: BasemapId,
): Promise<HTMLCanvasElement> {
  const size = map.getSize();
  const canvas = document.createElement('canvas');
  canvas.width = size.x;
  canvas.height = size.y;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo obtener contexto 2D del canvas de export.');

  await drawTileLayersToCanvas(map, ctx, basemap);
  await drawOverlayPaneToCanvas(map, ctx);
  return canvas;
}

/* ---------- Sprite del pin CBR (memizado) ---------- */

let _pinSpritePromise: Promise<HTMLImageElement> | null = null;

/**
 * Serializa el SVG del pin carmesí a un `Image` HTML cargable por `drawImage`.
 * Se cachea en singleton porque las ~74k invocaciones comparten la misma
 * textura: rasterizar el sprite una vez cuesta ~10 ms, no millones.
 */
function loadCbrPinSprite(): Promise<HTMLImageElement> {
  if (_pinSpritePromise) return _pinSpritePromise;
  _pinSpritePromise = new Promise((resolve, reject) => {
    // `cbrPinSvg()` ya emite el `xmlns` (ver lib/cbr-points.ts), que es lo
    // único que un `data:image/svg+xml` necesita para rasterizar.
    //
    // NO reintroducir aquí un `.replace('<svg ', 'xmlns="…" ')`: `replace`
    // SUSTITUYE la cadena buscada, así que ese intento de "insertar" el
    // namespace se comía el nombre del elemento y dejaba
    // `xmlns="…" width="24" …>` — XML inválido, `img.onerror`, y el export
    // caía con «No se pudo rasterizar el sprite del pin CBR». Segundo fallo
    // del export detectado en la auditoría del 2026-08-28, oculto tras el
    // primero (`getAllChildMarkers`) hasta que se arregló aquel.
    const svg = cbrPinSvg();
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo rasterizar el sprite del pin CBR'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  return _pinSpritePromise;
}

/* ---------- Composite de marcadores CBR visibles ---------- */

/**
 * Itera todos los markers del cluster y, para cada uno, se queda con su padre
 * visible (`getVisibleParent`): si el marker se muestra suelto, ese es su
 * padre; si está agrupado, el padre es un anillo `L.MarkerCluster`. Luego
 * deduplica por identidad y dibuja lo que efectivamente el usuario ve en
 * pantalla. El agrupamiento lo decide el `MarkerClusterGroup` de `MapView`
 * (`maxClusterRadius: 65`); este compositor no agrupa por su cuenta, solo
 * refleja el padre visible. La bounding box se infla un 10 % para no perder
 * nada en el borde durante un paneo brusco justo antes del export.
 *
 * ## NO cambiar `getLayers()` por `getAllChildMarkers()`
 *
 * Los tipos invitan a hacerlo y el resultado es una excepción en tiempo de
 * ejecución que rompe el export entero:
 *
 * > `TypeError: cluster.getAllChildMarkers is not a function`
 *
 * `getAllChildMarkers()` es un método de **`L.MarkerCluster`** — un nodo del
 * árbol de clústeres — y no del **`MarkerClusterGroup`**, que es lo que
 * recibe esta función. En `leaflet.markercluster@1.5.3` el grupo implementa
 * `getLayers()` (`leaflet.markercluster-src.js:513`) y solo la clase de
 * clúster implementa `getAllChildMarkers` (`:1440`).
 *
 * La trampa es que `@types/leaflet.markercluster` **declara**
 * `getAllChildMarkers(): Marker[]` también en la interfaz del grupo
 * (`index.d.ts:250`), así que `tsc --noEmit` pasa en verde y el fallo solo
 * aparece cuando alguien pulsa el botón. Estuvo roto y sin detectar hasta la
 * auditoría del 2026-08-28 (`docs/historico/auditoria-ux-2026-08.md`).
 */
async function drawCbrMarkers(
  canvas: HTMLCanvasElement,
  map: L.Map,
  cluster: L.MarkerClusterGroup,
): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // `getLayers()` devuelve `Layer[]` en los tipos; en este grupo son siempre
  // los marcadores CBR que MapView le añadió, así que el cast es seguro.
  const allMarkers = cluster.getLayers() as L.Marker[];
  const sprite = await loadCbrPinSprite();
  const visibleBounds = map.getBounds().pad(0.1);

  const seen = new Set<unknown>();
  for (const child of allMarkers) {
    // `getVisibleParent` sube por `__parent` hasta encontrar un nodo con
    // `_icon` — o sea, algo realmente pintado en el DOM — y devuelve **null**
    // si no hay ninguno (`leaflet.markercluster-src.js:675`). Con ~85k
    // marcadores eso es la norma, no la excepción: casi todos quedan fuera
    // del viewport y ni ellos ni sus clústeres tienen icono. Sin este guard,
    // el primer marcador fuera de pantalla tiraba
    // `Cannot read properties of null (reading 'getLatLng')` y se llevaba el
    // export entero por delante. Que no haya padre visible ES el caso a
    // saltar: significa que el usuario no lo está viendo.
    const visible = cluster.getVisibleParent(child) as L.Marker | null;
    if (!visible) continue;
    if (seen.has(visible)) continue;
    seen.add(visible);

    const latlng = visible.getLatLng();
    if (!visibleBounds.contains(latlng)) continue;
    const pos = map.latLngToContainerPoint(latlng);

    // `L.MarkerCluster` expone getChildCount(); los singletons no. Duck-typing
    // evita depender del árbol de herencia exacto de la librería.
    if (typeof (visible as L.MarkerCluster).getChildCount === 'function') {
      drawClusterBubble(ctx, pos, (visible as L.MarkerCluster).getChildCount());
    } else {
      // Singleton: el iconAnchor del divIcon está en [12, 32], así que la
      // punta del pin calza exactamente en (pos.x, pos.y).
      ctx.drawImage(sprite, pos.x - 12, pos.y - 32, 24, 32);
    }
  }
}

/**
 * Anillo de clúster, espejo exacto del SVG que pinta `MapView` en vivo:
 * velo interior carmesí y trazo principal, sin halo blanco ni texto. El
 * conteo solo existe en el `title`/`aria-label` del DOM.
 *
 * `iconAnchor` del divIcon es la mitad de su `boxSize`, así que el centro del
 * anillo cae exactamente en `pos` (el padding del SVG y el mínimo de 24 px
 * solo reservan área clickeable, no desplazan la geometría). El canvas del
 * export se crea 1:1 con el tamaño CSS del mapa, sin factor DPR.
 */
function drawClusterBubble(
  ctx: CanvasRenderingContext2D,
  pos: L.Point,
  count: number,
): void {
  paintCbrRing(ctx, pos.x, pos.y, count);
}

/* ---------- Marco: norte + escala + atribuciones ---------- */

/** Anchura típica de una barra de escala: ~1/6 del ancho del mapa (en píxeles),
 *  redondeada al primer valor "lindo" (1, 2, 5, 10, 20, 50…) en metros. */
function niceScaleMeters(meters: number): number {
  const steps = [
    1, 2, 5, 10, 20, 50, 100, 200, 500,
    1000, 2000, 5000, 10000, 20000, 50000,
    100000, 200000, 500000, 1000000,
  ];
  return steps.find((s) => s >= meters) ?? meters;
}

/** Misma fórmula ground resolution que Leaflet, basada en la circunferencia
 *  ecuatorial (40075016.686 m) y la latitud del centro del mapa. */
function metersPerPixel(map: L.Map): number {
  const lat = map.getCenter().lat;
  return (
    (40075016.686 * Math.cos((lat * Math.PI) / 180)) /
    Math.pow(2, map.getZoom() + 8)
  );
}

function drawScaleBar(
  ctx: CanvasRenderingContext2D,
  map: L.Map,
  origin: { x: number; y: number },
): void {
  const mPerPx = metersPerPixel(map);
  const targetMeters = (ctx.canvas.width - origin.x * 2) / 6 * mPerPx;
  const widthM = niceScaleMeters(targetMeters);
  const widthPx = widthM / mPerPx;

  const x = origin.x;
  const y = origin.y;

  // Fondo blanco translúcido para que se lea sobre cualquier tile
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(x - 4, y - 14, widthPx + 8, 22);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x - 4, y - 14, widthPx + 8, 22);

  // Barra con segmentos alternados (estilo Google Earth Pro)
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(x, y - 4, widthPx, 6);
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y - 4, widthPx / 2, 6);

  // Etiqueta "N km" o "N m" según magnitud
  ctx.fillStyle = '#1f2937';
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(
    widthM >= 1000 ? `${(widthM / 1000).toLocaleString('es-CL')} km` : `${widthM} m`,
    x + widthPx / 2,
    y - 8,
  );

  // Escala numérica a la derecha de la barra. El PNG sale a un píxel por
  // píxel CSS, así que vale la misma convención de 96 ppp que en pantalla;
  // impreso a otro tamaño, manda la barra.
  const numerica = formatoEscala(map.getCenter().lat, map.getZoom());
  if (!numerica) return;
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const tx = x + widthPx + 12;
  const tw = ctx.measureText(numerica).width;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(tx - 4, y - 14, tw + 8, 22);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.strokeRect(tx - 4, y - 14, tw + 8, 22);
  ctx.fillStyle = '#1f2937';
  ctx.fillText(numerica, tx, y - 3);
}

/** Etiquetas de las mediciones fijadas. Las líneas y vértices ya vienen en el
 *  canvas vectorial del overlayPane; las etiquetas son DOM y se pintan aquí. */
function drawMeasurementLabels(ctx: CanvasRenderingContext2D, map: L.Map, mediciones: readonly MedicionExport[]): void {
  ctx.save();
  ctx.font = 'bold 12px sans-serif';
  ctx.textBaseline = 'middle';
  for (const { anchor, texto } of mediciones) {
    const p = map.latLngToContainerPoint(anchor);
    const w = ctx.measureText(texto).width + 12;
    const x = Math.round(p.x - w / 2);
    const y = Math.round(p.y - 22);
    if (x + w < 0 || y + 20 < 0 || x > ctx.canvas.width || y > ctx.canvas.height) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillRect(x, y, w, 20);
    ctx.strokeStyle = '#ea580c';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 19);
    ctx.fillStyle = '#7c2d12';
    ctx.textAlign = 'center';
    ctx.fillText(texto, x + w / 2, y + 10.5);
  }
  ctx.restore();
}

/**
 * Etiquetas KML que están en pantalla (`useKmlEtiquetas`), con su mismo tamaño,
 * posición y halo: el anexo tiene que decir qué lote es cada uno.
 */
function drawKmlLabels(ctx: CanvasRenderingContext2D, map: L.Map, etiquetas: readonly EtiquetaExport[]): void {
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.9)';
  ctx.fillStyle = '#ffffff';
  for (const { lat, lng, texto, dx, dy, centrada, px } of etiquetas) {
    const p = map.latLngToContainerPoint([lat, lng]);
    ctx.font = etiquetaFont(px);
    ctx.textAlign = centrada ? 'center' : 'left';
    ctx.lineWidth = 3.5;
    ctx.strokeText(texto, p.x + dx, p.y + dy);
    ctx.fillText(texto, p.x + dx, p.y + dy);
  }
  ctx.restore();
}

function drawCompass(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r = 30,
): void {
  ctx.save();

  // === Disco blanco translúcido + sombra suave ===
  // La sombra solo afecta el primer `fill` (el del disco). Para los strokes
  // siguientes la desactivamos con shadowColor='transparent' para que las
  // marcas y anillos no proyecten fantasma.
  ctx.shadowColor = 'rgba(15,23,42,0.28)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fill();
  ctx.shadowColor = 'transparent';

  // === Anillo exterior + anillo interior muy fino ===
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(15,23,42,0.5)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, r - 3.5, 0, Math.PI * 2);
  ctx.lineWidth = 0.5;
  ctx.strokeStyle = 'rgba(15,23,42,0.22)';
  ctx.stroke();

  // === Marcas de tick (16 marcas, cada 22.5°; las 4 cardinales N/E/S/W son
  //     más largas) — el detalle de instrumentos cartográficos. ===
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = 'rgba(15,23,42,0.6)';
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2 - Math.PI / 2; // arranca arriba (12 en punto)
    const isCardinal = i % 4 === 0;
    const inner = isCardinal ? r - 7 : r - 4;
    const outer = r - 1.5;
    const x1 = cx + Math.cos(angle) * inner;
    const y1 = cy + Math.sin(angle) * inner;
    const x2 = cx + Math.cos(angle) * outer;
    const y2 = cy + Math.sin(angle) * outer;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // === Aguja de dos colores (estilo instrumento de precisión) ===
  const tip = r - 9;            // longitud de cada mitad
  const base = 3.2;             // ancho del hombro (a nivel del centro)
  const notch = r - 16;         // vértice interior por encima del centro

  // Mitad norte (rojo carmesí, color de marca CBR para que el norte se
  // identifique a primera vista con las entidades del mapa).
  ctx.beginPath();
  ctx.moveTo(cx, cy - tip);
  ctx.lineTo(cx - base, cy);
  ctx.lineTo(cx, cy - notch);
  ctx.lineTo(cx + base, cy);
  ctx.closePath();
  ctx.fillStyle = '#e11d48';
  ctx.fill();

  // Mitad sur (gris pizarra para contraste sobrio con el rojo del norte).
  ctx.beginPath();
  ctx.moveTo(cx, cy - notch);
  ctx.lineTo(cx - base, cy);
  ctx.lineTo(cx, cy + tip * 0.7);
  ctx.lineTo(cx + base, cy);
  ctx.closePath();
  ctx.fillStyle = '#475569';
  ctx.fill();

  // === Pin central (reloj de pulsera clásico) ===
  ctx.beginPath();
  ctx.arc(cx, cy, 1.4, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  // === Letra 'N' en sans-serif semibold, en blanco sobre la mitad roja ===
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 10px "Inter", "Segoe UI", system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', cx, cy - (tip - 6));

  ctx.restore();
}

/** Strip de atribución abajo del canvas, en una sola línea con fondo blanco
 *  translúcido. OpenStreetMap va primero (licencia ODbL, obligatoria). El
 *  resto, en el orden en que se pasan (capas activas). El corto espacio
 *  vertical privilegia tamaño de letra legible sobre el mapa completo. */
function drawAttributionStrip(
  ctx: CanvasRenderingContext2D,
  lines: string[],
): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const text = lines.join(' · ');
  ctx.save();
  ctx.font = '10px sans-serif';
  const tw = ctx.measureText(text).width;
  const padX = 6;
  const stripH = 16;
  const x = W - tw - padX * 2 - 4;
  const y = H - stripH;
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.fillRect(x, y, tw + padX * 2, stripH);
  ctx.fillStyle = '#1f2937';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, y + stripH / 2);
  ctx.restore();
}

/** Cajetín de trazabilidad (estilo «cajetín de plano»): tarjeta blanca
 *  translúcida con título en negrita (11 px) y detalles en cuerpo (10 px).
 *  Cada entrada lleva su muestra geométrica a la izquierda del título —
 *  fillRect 12×12 para polígonos, trazo grueso para líneas, círculo r=4
 *  para puntos — usando el mismo colorectal que la capa real en el mapa,
 *  para que el perito reconozca cada capa sin abrir el archivo de origen.
 *
 *  Se ancla en la esquina inferior izquierda, encima de la barra de
 *  escala; si excede el alto disponible se trunca con «… (más entradas
 *  omitidas)». El ancho del rectángulo se dimensiona al texto más largo
 *  (con padding) y se acota al 42 % del ancho del canvas. */
function drawMetadataCard(
  ctx: CanvasRenderingContext2D,
  entries: LayerMetadataEntry[],
  canvas: HTMLCanvasElement,
): void {
  if (!entries || entries.length === 0) return;

  const margin = 18;
  const padding = 12;
  const lineHeight = 14;
  const swatchSize = 12;          // px del cuadrado / línea
  const swatchGap = 6;            // aire entre muestra y texto
  const textIndent = swatchSize + swatchGap; // = 18, uniform indent
  const titleFont = '600 11px "Inter", "Segoe UI", system-ui, sans-serif';
  const detailFont = '10px "Inter", "Segoe UI", system-ui, sans-serif';

  /** Una línea de la pila rinde el texto más la entry a la que pertenece
   *  (para poder dibujar el swatch del color apropiado en el renglón de
   *  título). */
  type LayoutLine = { text: string; isTitle: boolean; entry?: LayerMetadataEntry };

  // Layout plano: cada title o detail line termina en un renglón. Los '\n'
  // dentro de `details` se respetan. Entre entries NO insertamos línea en
  // blanco: el tipo de letra del título bold crea el corte visual.
  // Los renglones de detalle se parten por palabras al ancho máximo de la
  // tarjeta: sin esto, un detalle largo (el aviso de licencia de Copernicus,
  // el descargo de CIREN) se salía del fondo blanco y quedaba ilegible.
  const maxTextWidth = canvas.width * 0.42 - padding * 2 - textIndent;
  const wrap = (line: string): string[] => {
    ctx.save();
    ctx.font = detailFont;
    const out: string[] = [];
    let current = '';
    for (const word of line.split(' ')) {
      const next = current ? `${current} ${word}` : word;
      if (current && ctx.measureText(next).width > maxTextWidth) {
        out.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    if (current) out.push(current);
    ctx.restore();
    return out;
  };
  const layout: LayoutLine[] = [];
  for (const entry of entries) {
    if (entry.title) layout.push({ text: entry.title, isTitle: true, entry });
    const detailLines = entry.details.split('\n');
    for (const line of detailLines) {
      if (line.length > 0) for (const part of wrap(line)) layout.push({ text: part, isTitle: false });
    }
  }
  if (layout.length === 0) return;

  // Mide el ancho del renglón más ancho, sumando la indent uniforme para
  // que las líneas de detalle (sin swatch) respeten la misma alineación
  // que el título — sin esto, los detalles arrancarían donde el título
  // termina y se rompería la jerarquía visual.
  let maxWidth = 0;
  for (const line of layout) {
    ctx.save();
    ctx.font = line.isTitle ? titleFont : detailFont;
    const w = ctx.measureText(line.text).width + textIndent;
    ctx.restore();
    if (w > maxWidth) maxWidth = w;
  }

  const availableHeight = canvas.height - margin * 2 - 60; // -60 deja sitio a la escala + brújula
  const desiredHeight = layout.length * lineHeight + padding * 2;
  const truncatedHeight = Math.min(desiredHeight, availableHeight);
  const linesPerCard = Math.max(
    1,
    Math.floor((truncatedHeight - padding * 2) / lineHeight),
  );
  const fullLines = layout.slice(0, linesPerCard);
  if (layout.length > linesPerCard) {
    fullLines.push({ text: '… (más entradas omitidas)', isTitle: false });
  }

  const cardWidth = Math.min(canvas.width * 0.42, maxWidth + padding * 2);
  const cardHeight = fullLines.length * lineHeight + padding * 2;

  // Posición: esquina inferior izquierda, encima de la barra de escala.
  // La escala ocupa ~24 px arriba del borde (caja de bg de 22 px, baseline
  // a `canvas.height - margin - 6`); dejamos 6 px de aire y luego el cajetín.
  const x = margin;
  const y = canvas.height - margin - 30 - cardHeight;

  ctx.save();

  // Tarjeta con sombra sutil para separarla del mapa (aunque no tanta como
  // la brújula: el cajetín es más grande y no debe verse "flotante").
  ctx.shadowColor = 'rgba(15,23,42,0.12)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(x, y, cardWidth, cardHeight);

  // Borde
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 0.5;
  ctx.strokeStyle = 'rgba(15,23,42,0.35)';
  ctx.strokeRect(x + 0.5, y + 0.5, cardWidth - 1, cardHeight - 1);

  // Texto + muestras. Todas las líneas arrancan en `textIndent` (alineación
  // profesional). Solo el renglón de título pinta su swatch a la izquierda.
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  const swatchX = x + padding;
  const textX = swatchX + textIndent;
  let cursorY = y + padding;
  for (const line of fullLines) {
    if (line.text) {
      ctx.font = line.isTitle ? titleFont : detailFont;
      ctx.fillStyle = line.isTitle ? '#0f172a' : '#475569';
      if (line.isTitle && line.entry?.color) {
        drawMetadataSwatch(
          ctx,
          line.entry.color,
          line.entry.shape ?? 'square',
          swatchX,
          cursorY - 1, // compensar el ascent tipográfico del título
          swatchSize,
        );
      }
      ctx.fillText(line.text, textX, cursorY);
    }
    cursorY += lineHeight;
  }
  ctx.restore();
}

/** Pinta la muestra geométrica de 12×12 px a la izquierda del título en el
 *  cajetín. Implementación única para centralizar las 3 formas (square /
 *  line / dot) — si añadimos otros tipos (cross, star, etc.) hay un solo
 *  sitio donde tocar. */
function drawMetadataSwatch(
  ctx: CanvasRenderingContext2D,
  color: string,
  shape: LayerMetadataShape,
  x: number,
  y: number,
  size: number,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  if (shape === 'dot') {
    // Marcador puntual centrado verticalmente en el swatch.
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, Math.max(3, size / 2 - 1), 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === 'line') {
    // Trazo grueso con extremos redondeados que se siente como una calzada
    // en miniatura (refleja la naturaleza lineal de la capa en el mapa).
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 1, y + size / 2);
    ctx.lineTo(x + size - 1, y + size / 2);
    ctx.stroke();
  } else {
    // Por defecto, cuadrado relleno — el caso de polígono/área (compatible
    // con lo que ya usábamos antes del swatch).
    ctx.fillRect(x, y, size, size);
  }
  ctx.restore();
}

function drawFrame(
  canvas: HTMLCanvasElement,
  map: L.Map,
  opts: MapExportOptions,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Margen interno: deja un anillo para que la brújula y la escala no se
  // pisen con el borde del canvas al hacer zoom-out extremo.
  const margin = 18;
  const compassR = 30;

  const kml = opts.kmlEtiquetas;
  if (kml && kml.etiquetas.length > 0) drawKmlLabels(ctx, map, kml.etiquetas);

  // Brújula en la esquina superior derecha (centro de la rosa a
  // `width-margin-r` píxeles del borde derecho).
  drawCompass(ctx, canvas.width - margin - compassR, margin + compassR, compassR);

  if (opts.mediciones && opts.mediciones.length > 0) drawMeasurementLabels(ctx, map, opts.mediciones);

  // Cajetín de trazabilidad legal — encima de la barra de escala para no
  // robarnos el bottom-left tradicional. El ancho se adapta al contenido.
  // Si el solape (o el tope) dejó nombres fuera, el anexo lo dice: al alejarse
  // para incluir los comparables, los lotes chicos pierden su etiqueta.
  const metadata = [...(opts.metadata ?? [])];
  if (kml && kml.etiquetas.length < kml.enVista) {
    metadata.push({
      title: 'Etiquetas KML',
      details: `Se muestran ${kml.etiquetas.length} de ${kml.enVista} nombres en esta escala`,
    });
  }
  if (metadata.length > 0) drawMetadataCard(ctx, metadata, canvas);

  drawScaleBar(ctx, map, { x: margin, y: canvas.height - margin - 6 });

  const baseAttribution = getBasemap(opts.basemap ?? DEFAULT_BASEMAP_ID).attributionText;
  const atts: string[] = baseAttribution ? [baseAttribution] : [];
  if (opts.showProtected) atts.push(ATTRIBUTION_PROTECTED);
  if (opts.showUrbanLimit) atts.push(ATTRIBUTION_URBAN);
  if (opts.showComunas) atts.push(ATTRIBUTION_COMUNAS);
  if (opts.showRedVial) atts.push(ATTRIBUTION_RED_VIAL);
  if (opts.showRedDrenaje) atts.push(ATTRIBUTION_RED_DRENAJE);
  if (opts.showLineasTransmision) atts.push(ATTRIBUTION_LINEAS_TRANSMISION);
  if (opts.showRedFerroviaria) atts.push(ATTRIBUTION_RED_FERROVIARIA);
  if (opts.showSuelos) atts.push(ATTRIBUTION_SUELOS);
  if (opts.showBioclima) atts.push('WorldClim 2.1 · Fick y Hijmans (2017) · CC BY 4.0 · 1970–2000');
  if (opts.showCatastroFruticola) atts.push(ATTRIBUTION_CATASTRO);
  if (opts.showVegetacional) atts.push(ATTRIBUTION_VEGETACIONAL);
  if (opts.showHumedales) atts.push(ATTRIBUTION_HUMEDALES);
  if (opts.showZonificacionPrc || opts.showZonificacionPri) atts.push('MINVU · Instrumentos de Planificación Territorial (no reemplaza el CIP)');
  if (opts.showPropiedadesRurales) atts.push(ATTRIBUTION_PROPIEDADES_RURALES);
  // Puntos y mapa de calor comparten fuente: se cita una vez.
  if (opts.showHexbins) atts.push(ATTRIBUTION_HEXBINS);
  else if (opts.showPoints) atts.push(ATTRIBUTION_TRANSACCIONES);
  if (opts.showNdviVisual) atts.push(NDVI_VISUAL_ATTRIBUTION);
  if (opts.showRelieve) atts.push('Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014, © Airbus DS 2014-2018 · COPERNICUS, EU/ESA');
  drawAttributionStrip(ctx, atts);
}

/* ---------- API pública ---------- */

export type LayerExportFlags = {
  showBioclima: boolean;
  showPoints: boolean;
  showProtected: boolean;
  showUrbanLimit: boolean;
  showComunas: boolean;
  showRedVial: boolean;
  showRedDrenaje: boolean;
  showLineasTransmision: boolean;
  showRedFerroviaria?: boolean;
  showSuelos: boolean;
  showCatastroFruticola: boolean;
  showVegetacional: boolean;
  /** Humedales MMA. Los píxeles entran solos (L.ImageOverlay del overlayPane);
   *  la bandera solo agrega la atribución del PNG. */
  showHumedales: boolean;
  showZonificacionPrc?: boolean;
  showZonificacionPri?: boolean;
  showPropiedadesRurales: boolean;
  /** Mapa de calor de valor ($/m² por hexágono). Se rasteriza solo con la
   *  captura de vectores (es un L.geoJSON sobre el canvas compartido); esta
   *  bandera existe para la atribución obligatoria del PNG. */
  showHexbins: boolean;
  /** NDVI Visual. Los píxeles entran solos al export (es un L.ImageOverlay
   *  del overlayPane que `drawOverlayPaneToCanvas` compositea con su
   *  opacidad); la bandera solo exige la atribución Copernicus del PNG. */
  showNdviVisual: boolean;
  /** Relieve Copernicus: los píxeles entran solos (L.ImageOverlay); la
   *  bandera agrega el aviso obligatorio de la licencia. */
  showRelieve?: boolean;
};

/** Forma de la muestra (swatch) que precede al título en el cajetín. Cada
 *  color del swatch se corresponde con la capa real del mapa — el mismo
 *  verde de las áreas protegidas, el ámbar del PRC, el violeta de la red
 *  MOP, etc. — para que el perito reconozca cada capa en el PNG sin
 *  tener que mirar el mapa. */
export type LayerMetadataShape = 'square' | 'line' | 'dot';

/**
 * Una entrada del cajetín de trazabilidad (estilo «cajetín de plano»): un
 * título corto en negrita (11 px) y un bloque de detalles en cuerpo (10 px)
 * que soporta `\n` para líneas múltiples. El renderer del cajetín dibuja una
 * muestra geométrica a la izquierda del título usando `color` + `shape`, y
 * mide el ancho del texto más largo con `ctx.measureText` para dimensionar
 * el rectángulo.
 *
 * Ejemplo:
 *   { title: 'Límite urbano (PRC)',
 *     details: 'Comuna: Coyhaique\nInstrumento: PRC Coyhaique\nFuente: MINVU',
 *     color: '#c2410c',
 *     shape: 'square' }
 */
export type LayerMetadataEntry = {
  title: string;
  details: string;
  /** Colorectal principal de la capa en el mapa. Si se omite, no se dibuja
   *  swatch junto al título (útil para entradas de metadatos administrativos
   *  que no tienen una capa visual asociada). */
  color?: string;
  /** Forma de la muestra. Por defecto: 'square' (cuadrado 12×12 relleno).
   *  - 'square': fillRect — para capas de polígono / áreas protegidas / DPA.
   *  - 'line':   strokeRound 3 px — para capas lineales (red caminera /
   *              drenaje, límites comunales a veces).
   *  - 'dot':    arco lleno r=4 — para capas de marcadores puntuales
   *              (transacciones CBR o KML de puntos). */
  shape?: LayerMetadataShape;
};

export type MapExportOptions = LayerExportFlags & {
  cluster: L.MarkerClusterGroup | null;
  /** Mapa base vigente. Decide el filtro replicado sobre los tiles del canvas
   *  y la atribución obligatoria del PNG (cada proveedor tiene la suya). */
  basemap?: BasemapId;
  /** Trazabilidad legal del export — pintada como cajetín en la esquina
   *  inferior izquierda (sobre la escala). Si `undefined` o vacío, no se
   *  dibuja cajetín. */
  metadata?: LayerMetadataEntry[];
  /** Mediciones fijadas con «Medir»: sus etiquetas (las líneas ya están en el
   *  canvas vectorial). */
  mediciones?: readonly MedicionExport[];
  /** Etiquetas KML a la vista (los pines y polígonos ya están en el canvas). */
  kmlEtiquetas?: EtiquetasExport;
  /** La captura base venció `EXPORT_TIMEOUT_MS`: el canvas solo trae el marco.
   *  El anexo PDF lo usa para decir «mapa no disponible». */
  onTimeout?: () => void;
};

/** [[sur, oeste], [norte, este]]. */
export type ExtensionExport = [[number, number], [number, number]];

export type MapExportRequest = {
  metadata?: LayerMetadataEntry[];
  /** Con encuadre no se descarga nada: el mapa vuela ahí, se captura, vuelve
   *  a la vista del usuario y se devuelve el canvas (anexo PDF). */
  encuadre?: ExtensionExport;
};

/** Handle imperativo que MapView publica para la página. Devuelve el canvas
 *  solo cuando se pidió con `encuadre` y la captura salió completa. */
export type MapExportHandle = (args?: MapExportRequest) => Promise<HTMLCanvasElement | null>;

const ENCUADRE_PADDING_PX = 40;
const ENCUADRE_ZOOM_MAX = 17;
/** Pausa fija tras mover el mapa: agrupamiento CBR y debounce de los rasters. */
const ENCUADRE_ASENTAR_MS = 1500;
const ENCUADRE_ESPERA_MAX_MS = 6000;

const esperar = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function mapaCargando(map: L.Map): boolean {
  let cargando = false;
  map.eachLayer((layer) => {
    if (layer instanceof L.TileLayer && layer.isLoading()) cargando = true;
  });
  return (
    cargando ||
    Array.from(map.getPanes().overlayPane.querySelectorAll('img')).some((img) => !img.complete)
  );
}

/**
 * Encuadra `extension`, espera a que carguen las teselas, ejecuta `capturar` y
 * devuelve el mapa a la vista que tenía, pase lo que pase. El zoom se fuerza a
 * entero: el compositor de teselas calcula su grilla sobre el zoom del mapa y
 * con un nivel fraccionario (`zoomSnap` 0,25) quedarían corridas.
 */
export async function conEncuadre<T>(
  map: L.Map,
  extension: ExtensionExport,
  capturar: () => Promise<T>,
): Promise<T> {
  const centro = map.getCenter();
  const zoom = map.getZoom();
  const bounds = L.latLngBounds(extension);
  const margen = L.point(ENCUADRE_PADDING_PX * 2, ENCUADRE_PADDING_PX * 2);
  const ideal = map.getBoundsZoom(bounds, false, margen);
  try {
    map.setView(bounds.getCenter(), Math.min(ENCUADRE_ZOOM_MAX, Math.floor(ideal)), { animate: false });
    await esperar(ENCUADRE_ASENTAR_MS);
    const limite = Date.now() + ENCUADRE_ESPERA_MAX_MS;
    while (mapaCargando(map) && Date.now() < limite) await esperar(100);
    return await capturar();
  } finally {
    map.setView(centro, zoom, { animate: false });
  }
}

/** Una etiqueta KML dibujada: ancla, desfase en px y si va centrada en él. */
export type EtiquetaExport = {
  lat: number;
  lng: number;
  texto: string;
  dx: number;
  dy: number;
  centrada: boolean;
  px: number;
};

/** `enVista`: cuántas había en el encuadre antes de descartar solapes. */
export type EtiquetasExport = { etiquetas: readonly EtiquetaExport[]; enVista: number };

export type MedicionExport = { anchor: L.LatLngExpression; texto: string };

/**
 * Orquesta las tres pistas: tiles + vectores → pines CBR → marco. Devuelve
 * el canvas final. La descarga o composición adicional queda en manos de
 * quien llama (`downloadCanvas` aquí abajo, o subida al servidor, etc.).
 */
export async function exportMapToPng(
  map: L.Map,
  opts: MapExportOptions,
): Promise<HTMLCanvasElement> {
  // `Promise.race` con timeout: si la captura se cuelga (tile remoto que
  // nunca responde, red caída, canvas tainted sin imagen fallback), después
  // de EXPORT_TIMEOUT_MS devolvemos lo que se haya podido pintar hasta el
  // momento en lugar de dejar al usuario varado con "Generando PNG…" para
  // siempre. El canvas estará incompleto, pero el frame (norte + escala +
  // atribuciones) y los pines CBR ya renderizados sí aparecerán — útil como
  // captura diagnóstica y mejor que nada.
  const capturePromise = (async () => {
    const canvas = await captureBaseCanvas(map, opts.basemap ?? DEFAULT_BASEMAP_ID);
    if (opts.showPoints && opts.cluster) {
      await drawCbrMarkers(canvas, map, opts.cluster);
    }
    return canvas;
  })();

  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<HTMLCanvasElement>((resolve) => {
    timeoutHandle = setTimeout(() => {
      opts.onTimeout?.();
      // Devolvemos un canvas en blanco del tamaño del mapa: el drawFrame
      // añadirá el norte/escala/atribución encima, así que el usuario ve
      // explícitamente que la captura base falló.
      const fallback = document.createElement('canvas');
      fallback.width = map.getSize().x;
      fallback.height = map.getSize().y;
      resolve(fallback);
    }, EXPORT_TIMEOUT_MS);
  });

  const canvas = await Promise.race([capturePromise, timeoutPromise]);
  if (timeoutHandle) clearTimeout(timeoutHandle);
  drawFrame(canvas, map, opts);
  return canvas;
}

/**
 * Genera el nombre de archivo con timestamp local: legible para un anexo de
 * informe y ordenable en una carpeta de varias exportaciones del mismo día.
 */
export function exportFilename(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = now.getFullYear();
  const mm = pad(now.getMonth() + 1);
  const dd = pad(now.getDate());
  const hh = pad(now.getHours());
  const mi = pad(now.getMinutes());
  return `sig-suelo-${yyyy}-${mm}-${dd}-${hh}${mi}.png`;
}

/**
 * Dispara la descarga del canvas como PNG vía anchor + `toBlob`. La URL
 * temporal se revoca al segundo siguiente — suficiente para que el click se
 * procese antes de la limpieza.
 */
export function downloadCanvas(canvas: HTMLCanvasElement, filename: string): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}
