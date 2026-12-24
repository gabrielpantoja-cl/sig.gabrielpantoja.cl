/**
 * Search manifest for the layer sidebar.
 *
 * The catalogue itself is inline JSX in `src/components/LayersControl.tsx` —
 * each row owns its own checkbox, swatch, legend and controls, so there is no
 * data array to filter. This manifest is the INDEX those rows are filtered
 * against: one entry per thematic layer, grouped exactly the way the sidebar
 * renders its category headers, plus the group-level keywords.
 *
 * Two invariants keep it honest:
 *
 * 1. Every entry's `id` is a `CatalogLayerId`, and `LayerRow` REQUIRES a
 *    `layerId` of that type — a typo is a compile error, not a row that
 *    silently disappears from search.
 * 2. Filtering and counting share ONE predicate (`layerMatches`), so the
 *    "No layers found" empty state can never disagree with the visible rows.
 *
 * KNOWN DRIFT: `label` here duplicates the literal passed to `LayerRow` in the
 * JSX. Rename a layer in one place and search goes stale in the other — there
 * is no way to enforce that link without restructuring the catalogue into a
 * data array, which would cost more than it saves. Keep them in sync.
 *
 * Normalisation uses `toLowerCase()` + `normalize('NFD')` + a BMP combining
 * range instead of `\p{Diacritic}`: `tsconfig.json` targets ES2017 and the
 * Unicode property escape is ES2018 syntax, so TS would reject it. NFD is the
 * load-bearing half — without it the precomposed `á`/`í` of "Áreas"/"Líneas"
 * never match the ASCII query a user actually types.
 */

export interface LayerCatalogEntry {
  id: string;
  label: string;
  /** One short line under the name in the catalogue: source · what it shows. */
  summary: string;
  /** Search-only words that do not belong in the summary: the layer's
   *  delivery kind («estática», «remota») survives the thematic regrouping
   *  here, so those queries keep finding exactly the layers they used to. */
  keywords?: string;
  description: string;
  /**
   * Oculta la capa de la interfaz (panel, buscador, contadores) sin borrarla:
   * la lógica de mapa, el route handler y el permalink se conservan intactos
   * para retomarla cuando la fuente esté disponible.
   */
  hidden?: boolean;
}

export interface LayerCatalogGroup {
  id: string;
  title: string;
  keywords: string;
  /** `readonly` because the catalog below is `as const`-frozen: widening it to
   *  a mutable array would hide accidental writes to the manifest. */
  layers: readonly LayerCatalogEntry[];
}

export const LAYER_CATALOG = [
  {
    id: 'cbr',
    title: 'Compraventas',
    keywords: 'escrituras mercado transaccion compra venta',
    layers: [
      {
        id: 'points',
        label: 'Compraventas',
        summary: 'Compraventas inscritas',
        description: 'Compraventas, elaboración propia a partir de registros públicos del SII y de los CBR: predio, rol, monto, destino SII, comuna',
      },
      {
        id: 'conservadores',
        label: 'Conservadores de Bienes Raíces',
        summary: 'Oficinas y su jurisdicción',
        description: 'Oficina de cada conservador con dirección y contacto; al hacer clic resalta su jurisdicción, las comunas que atiende',
      },
      {
        id: 'hexbins',
        label: 'Mapa de calor de valor ($/m²)',
        summary: 'Mediana de $/m² por destino SII',
        description: 'Mediana de valor por celda hexagonal, interpolada; escalonado por destino y cobertura de dato',
      },
    ],
  },
  {
    id: 'planning',
    title: 'Planificación territorial (MINVU)',
    keywords: 'planificacion territorial instrumentos ipt plan regulador normativa urbanismo zonificacion limite urbano',
    layers: [
      {
        id: 'urbanLimit',
        label: 'Límite urbano (PRC)',
        summary: 'MINVU · área urbana, todo zoom',
        keywords: 'capa estatica local geojson',
        description: 'Límite urbano de los Planes Reguladores Comunales, MINVU',
      },
      {
        id: 'zonificacionPrc',
        label: 'Zonificación PRC (plan regulador)',
        summary: 'MINVU · zonas y usos, desde z12',
        keywords: 'capa dinamica remota servicio arcgis bajo demanda',
        description: 'Zonas del Plan Regulador Comunal: código, usos permitidos y prohibidos; subdivisión mínima donde la ordenanza está transcrita',
      },
      {
        id: 'zonificacionPri',
        label: 'Planes intercomunales (PRI/PRM)',
        summary: 'MINVU · PRI, PRMS, PREMVAL',
        keywords: 'capa dinamica remota servicio arcgis bajo demanda',
        description: 'Planes reguladores intercomunales y metropolitanos: uso de suelo, extensión urbana y riesgos, incluida el área rural normada',
      },
    ],
  },
  {
    id: 'admin',
    title: 'Límites y predios',
    keywords: 'limites administrativos division politica predios catastro rol deslindes',
    layers: [
      {
        id: 'comunas',
        label: 'Límites comunales (DPA)',
        summary: 'SUBDERE · comunas y regiones',
        keywords: 'capa estatica local geojson',
        description: 'División político administrativa SUBDERE: comuna, provincia, región, código CUT',
      },
      {
        id: 'siiPredios',
        label: 'Deslindes prediales (SII)',
        summary: 'SII · polígonos de predios WMS',
        keywords: 'capa dinamica remota servicio arcgis bajo demanda',
        description: 'Deslindes prediales del Servicio de Impuestos Internos, servidos como capa dinámica remota (WMS por viewport)',
        hidden: true,
      },
      {
        id: 'propiedadesRurales',
        label: 'Propiedades rurales (CIREN)',
        summary: 'CIREN · predios con ROL',
        keywords: 'capa dinamica remota servicio arcgis bajo demanda',
        description: 'Polígonos prediales con ROL y comuna; búsqueda por ROL, 14 regiones',
      },
    ],
  },
  {
    id: 'environment',
    title: 'Medio ambiente',
    keywords: 'medio ambiente conservacion biodiversidad vegetacion humedales turberas ndvi sentinel',
    layers: [
      {
        id: 'protected',
        label: 'Áreas protegidas (RNAP)',
        summary: 'MMA · parques y reservas',
        keywords: 'capa estatica local geojson',
        description: 'Registro Nacional de Áreas Protegidas: parques, reservas y categorías del MMA',
      },
      {
        id: 'humedales',
        label: 'Humedales (MMA)',
        summary: 'MMA · inventario nacional',
        keywords: 'capa dinamica remota servicio arcgis bajo demanda',
        description: 'Inventario Nacional de Humedales y humedales urbanos declarados (Ley 21.202), con su resolución',
      },
      {
        id: 'vegetacional',
        label: 'Recursos vegetacionales (CONAF)',
        summary: 'CONAF · uso del suelo',
        keywords: 'capa dinamica remota servicio arcgis bajo demanda',
        description: 'Usos del suelo y especies vegetacionales, año regional del catastro CONAF',
      },
      {
        id: 'ndviVisual',
        label: 'NDVI Visual (Sentinel-2)',
        summary: 'Sentinel-2 · vigor vegetal',
        keywords: 'capa dinamica remota servicio arcgis bajo demanda',
        description: 'Raster continuo de vigor vegetal por viewport, Sentinel-2 L2A con máscara de nubes SCL; escala divergente',
      },
      {
        id: 'paisajes',
        label: 'Paisajes en el tiempo',
        summary: 'Sentinel-2 · videos del cambio',
        keywords: 'video nieve glaciares mapocho corredor humedal verde satelite ecoinformatica historia estatica',
        description: 'Casos con imágenes satelitales reales a lo largo de los años: video en el mapa, serie medida y datos descargables',
      },
    ],
  },
  {
    id: 'soil',
    title: 'Suelo y agro',
    keywords: 'suelo agricola agro agrologico fruticola huertos cultivos',
    layers: [
      {
        id: 'suelos',
        label: 'Suelos agrológicos (CIREN)',
        summary: 'CIREN · capacidad de uso I a VIII',
        keywords: 'capa dinamica remota servicio arcgis bajo demanda',
        description: 'Clases de aptitud de suelo I a VIII, servidas por CIREN; consulta por punto',
      },
      {
        id: 'catastroFruticola',
        label: 'Catastro frutícola (CIREN)',
        summary: 'CIREN-ODEPA · huertos',
        keywords: 'capa estatica local geojson',
        description: 'Productores de fruta por especie, ROL del predio y año del levantamiento CIREN-ODEPA',
      },
    ],
  },
  {
    id: 'infra',
    title: 'Infraestructura e hidrografía',
    keywords: 'infraestructura caminos vialidad hidrografia rios agua energia electricidad ferrocarril',
    layers: [
      {
        id: 'redVial',
        label: 'Red caminera (MOP)',
        summary: 'MOP Vialidad · caminos y su rol',
        keywords: 'capa estatica local geojson',
        description: 'Dirección de Vialidad MOP: caminos, rol de vialidad, toponimia oficial',
      },
      {
        id: 'redDrenaje',
        label: 'Red de drenaje (DGA)',
        summary: 'DGA · ríos y esteros',
        keywords: 'capa estatica local geojson',
        description: 'Ríos y esteros del Banco Nacional de Aguas: cuenca, subcuenca, jerarquía BNA',
      },
      {
        id: 'lineasTransmision',
        label: 'Líneas de transmisión eléctrica',
        summary: 'Energía / CEN · ejes referenciales',
        keywords: 'capa estatica local geojson',
        description: 'Ejes de líneas de tensión del Ministerio de Energía / CEN: kilovolts, circuito, estado',
      },
      {
        id: 'redFerroviaria',
        label: 'Red ferroviaria (BCN)',
        summary: 'BCN · vías férreas referenciales',
        keywords: 'capa estatica local geojson',
        description: 'Líneas férreas, trenes y ferrocarriles (EFE) de Arica a Chiloé, Biblioteca del Congreso: actividad 2016',
      },
    ],
  },
  {
    id: 'terrain',
    title: 'Relieve',
    keywords: 'relieve terreno topografia elevacion altura cota dem pendiente exposicion ladera sombreado hillshade copernicus',
    layers: [
      {
        id: 'relieve',
        label: 'Relieve (Copernicus GLO-30)',
        summary: 'Copernicus GLO-30 · 30 m',
        description: 'Sombreado, pendiente en clases SAG A–I y exposición de laderas; cota y pendiente por punto a 30 m',
      },
    ],
  },
  {
    id: 'climate',
    title: 'Bioclima',
    keywords: 'clima bioclimatico worldclim temperatura precipitacion variables',
    layers: [
      {
        id: 'bioclima',
        label: 'Bioclima (WorldClim)',
        summary: 'WorldClim 2.1 · 1970–2000',
        description: 'Temperatura media anual y precipitación anual, WorldClim 2.1, climatología 1970-2000',
      },
    ],
  },
] satisfies readonly LayerCatalogGroup[];

/** Id of a category rendered by the sidebar. */
export type LayerGroupId = (typeof LAYER_CATALOG)[number]['id'];

/** Id of a searchable thematic layer. */
export type CatalogLayerId = (typeof LAYER_CATALOG)[number]['layers'][number]['id'];

const GROUP_BY_ID = new Map<string, LayerCatalogGroup>(
  LAYER_CATALOG.map((group) => [group.id, group]),
);

/**
 * Lowercase, strip combining diacritics, trim. Idempotent, so every helper in
 * this module can normalise its own argument instead of trusting the caller
 * to have done it — there is exactly one way to canonicalise a query.
 */
export function normalizeLayerQuery(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

// Precomputed haystack per layer: its own label + description plus the parent
// group's title and keywords, so a category-level query ("planificacion",
// "medio ambiente") surfaces every member; per-layer `keywords` add the
// delivery kind ("estaticas", "remotas"). Built once at module scope — no work per
// keystroke, and no React purity concerns.
const SEARCH_TEXT = new Map<string, string>();
for (const group of LAYER_CATALOG) {
  const groupText = normalizeLayerQuery(`${group.title} ${group.keywords}`);
  for (const layer of group.layers) {
    const own = 'keywords' in layer ? layer.keywords : '';
    SEARCH_TEXT.set(layer.id, normalizeLayerQuery(`${layer.label} ${layer.summary} ${own} ${layer.description}`) + ' ' + groupText);
  }
}

const SUMMARY = new Map<string, string>();
for (const group of LAYER_CATALOG) {
  for (const layer of group.layers) SUMMARY.set(layer.id, layer.summary);
}

/** Short subtitle of a layer for its catalogue row. */
export function layerSummary(id: CatalogLayerId): string {
  return SUMMARY.get(id) ?? '';
}

/** True when the layer should be rendered in the UI (panel, search, counts). */
export function layerVisible(id: CatalogLayerId): boolean {
  for (const group of LAYER_CATALOG) {
    const entry = (group.layers as readonly LayerCatalogEntry[]).find((l) => l.id === id);
    if (entry) return entry.hidden !== true;
  }
  return true;
}

/**
 * Preview image of a layer: a real capture of the map with only that layer
 * on, generated by `scripts/build-layer-thumbs.mjs`. File name = layer id.
 */
export function layerThumbSrc(id: CatalogLayerId): string {
  return `/layer-thumbs/${id}.webp`;
}

/** Layers switched on, for the «Solo activas» filter; `null` = no filter. */
export type ActiveLayerFilter = ReadonlySet<CatalogLayerId> | null;

/** True when `id` matches the raw query (and, with `active`, is switched on).
   Empty query matches everything. Hidden layers never match: they stay out
   of search and counts. */
export function layerMatches(id: CatalogLayerId, rawQuery: string, active: ActiveLayerFilter = null): boolean {
  if (!layerVisible(id)) return false;
  if (active && !active.has(id)) return false;
  if (rawQuery === '') return true;
  const haystack = SEARCH_TEXT.get(id);
  if (haystack === undefined) return false;
  return haystack.includes(normalizeLayerQuery(rawQuery));
}

/** True when at least one member of the group matches — drives category headers. */
export function groupMatches(groupId: LayerGroupId, rawQuery: string, active: ActiveLayerFilter = null): boolean {
  if (rawQuery === '' && !active) return true;
  const group = GROUP_BY_ID.get(groupId);
  if (!group) return false;
  return group.layers.some((layer) => layerMatches(layer.id as CatalogLayerId, rawQuery, active));
}

/**
 * How many manifest layers match. Deliberately manifest-only: KML layers are
 * user data that does not belong in a static index, so `LayersControl` adds
 * their filtered count on top (see `matchCount` there).
 */
export function countLayerMatches(rawQuery: string, active: ActiveLayerFilter = null): number {
  if (rawQuery === '' && !active) return 0;
  let count = 0;
  for (const group of LAYER_CATALOG) {
    for (const layer of group.layers) {
      if (layerMatches(layer.id, rawQuery, active)) count += 1;
    }
  }
  return count;
}
