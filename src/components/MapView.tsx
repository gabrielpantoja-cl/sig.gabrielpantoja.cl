'use client';

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet.markercluster';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
// NO reimportar MarkerCluster.Default.css: sus burbujas verde/amarillo/naranjo
// con conteo quedaron reemplazadas por los anillos de `cbrClusterSvg()`. Sin
// ese CSS, markercluster usa nuestras clases `.cbr-cluster-icon` y el resto de
// MarkerCluster.css (animaciones, spiderfy) sigue funcionando.
import { PinCanvas } from '@/components/map/pin-canvas';
import { useKmlEtiquetas } from '@/components/map/useKmlEtiquetas';
import { PREFERENCIAS_DEFECTO, type PreferenciasMapa } from '@/lib/preferencias-mapa';
import type { GeocodeResult, MapPoint } from '@/lib/types';
import { lecturaCursor } from '@/lib/coordenadas';
import {
  basemapFilterKey,
  getBasemap,
  isDarkCanvas,
  prefersDark,
  DEFAULT_BASEMAP_ID,
  MAP_BOUNDS,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  type BasemapId,
} from '@/lib/basemap';
import type { Feature, Geometry } from 'geojson';
import {
  conEncuadre,
  downloadCanvas,
  exportFilename,
  exportMapToPng,
  type EtiquetasExport,
  type MapExportHandle,
} from '@/lib/map-export';
import { type NdviVisualEstado } from '@/lib/ndvi-visual';
import { categoryColor, type ProtectedAreaProps } from '@/lib/protected-areas';
import {
  URBAN_LIMIT_STYLE,
  type UrbanLimitProps,
} from '@/lib/urban-limit';
import { kmlDisplayName, kmlFeatureStyle, type KmlFeatureProps, type KmlLayer } from '@/lib/kml';
import {
  COMUNAS_STYLE,
  comunaFillColor,
  type ComunaProps,
} from '@/lib/comunas';
import { CBR_POINT_COLOR, cbrClusterSvg, cbrPinSvg } from '@/lib/cbr-points';
import { FallbackTileLayer } from '@/lib/tile-fallback';
import { useTransaccionesTiles } from '@/components/map/useTransaccionesTiles';
import type { TransaccionesLayer } from '@/lib/transacciones-tiles';
import { useStaticGeoJsonLayer } from '@/components/map/useStaticGeoJsonLayer';
import { useHexbinLayer, type HexbinSamples } from '@/components/map/useHexbinLayer';
import { useNdviVisualLayer } from '@/components/map/useNdviVisualLayer';
import { useBioclimaLayer } from '@/components/map/useBioclimaLayer';
import { useConservadoresLayer } from '@/components/map/useConservadoresLayer';
import { usePaisajesLayer } from '@/components/map/usePaisajesLayer';
import PaisajePopup from '@/components/map/PaisajePopup';
import PaisajeReproductor, { type CuadroEnPantalla } from '@/components/map/PaisajeReproductor';
import { paisajeMetadata } from '@/lib/paisajes';
import type { ConservadoresStatus } from '@/lib/conservadores';
import { useLocateControl } from '@/components/map/useLocateControl';
import {
  RELIEVE_DEFAULT_MODO,
  RELIEVE_EXPORT_URL,
  RELIEVE_MIN_ZOOM,
  RELIEVE_SERVICE_NAME,
  type RelieveModo,
} from '@/lib/relieve';
import { useMeasureControl, type MedicionFijada } from '@/components/map/useMeasureControl';
import { useFichaPredioLayer } from '@/components/map/useFichaPredioLayer';
import { formatoEscala, type Punto } from '@/lib/medicion';
import type { FichaPredio, PoligonoGeoJson } from '@/lib/analisis-predio';
import { RASTER_RETRY_EVENT, type RemoteRasterStatus } from '@/lib/remote-raster';
import { useViewportRaster } from '@/components/map/useViewportRaster';
import { usePointQuery, type PointQueryFlags } from '@/components/map/usePointQuery';
import {
  buildKmlPopup,
  buildLineaTransmisionPopup,
  buildPopup,
  buildRedDrenajePopup,
  buildRedFerroviariaPopup,
  buildRedVialPopup,
  esc,
} from '@/lib/map-popups';
import {
  ACTIVIDAD_GROUPS,
  actividadGroup,
  type RedFerroviariaProps,
} from '@/lib/red-ferroviaria';
import {
  ROAD_CLASS_GROUPS,
  roadClassGroup,
  type RedVialProps,
} from '@/lib/red-vial';
import {
  DRENAJE_TYPE_GROUPS,
  drenajeType,
  type RedDrenajeProps,
} from '@/lib/red-drenaje';
import {
  TENSION_GROUPS,
  tensionGroup,
  type LineaTransmisionProps,
} from '@/lib/lineas-transmision';
import {
  especieColor,
  type CatastroFruticolaProps,
} from '@/lib/catastro-fruticola';
import { type HexbinRampId, type HexbinStatus } from '@/lib/hexbins';
import { SUELOS_EXPORT_URL, SUELOS_MIN_ZOOM, SUELOS_SERVICE_NAME, type SuelosStatus } from '@/lib/suelos';
import { IPT_MIN_ZOOM, IPT_SERVICE_NAME, iptExportUrl } from '@/lib/ipt';
import { HUMEDALES_EXPORT_URL, HUMEDALES_MIN_ZOOM, HUMEDALES_SERVICE_NAME, type HumedalesStatus } from '@/lib/humedales';
import { VEGETACIONAL_EXPORT_URL, VEGETACIONAL_MIN_ZOOM, VEGETACIONAL_SERVICE_NAME } from '@/lib/vegetacional';
import type { PermalinkView } from '@/lib/permalink';
import type { Extension } from '@/lib/encuadre';
import type { ManifiestoCargador } from '@/lib/total-cargador';
import type { HexbinUnidad } from '@/lib/hexbins';
import { BIOCLIMA_DEFAULT_VARIABLE, type BioclimaVariable } from '@/lib/bioclima';
import { DEFAULT_LAYER_OPACITY, type LayerOpacity } from '@/lib/layer-opacity';
import {
  PROPIEDADES_RURALES_ATTRIBUTION,
  PROPIEDADES_RURALES_COLOR,
  PROPIEDADES_RURALES_EXPORT_URL,
  PROPIEDADES_RURALES_MIN_ZOOM,
  PROPIEDADES_RURALES_SERVICE_NAME,
  type PropiedadesRuralesStatus,
  type PropiedadRuralFeatureResponse,
} from '@/lib/propiedades-rurales';
import {
  SII_PREDIOS_ATTRIBUTION,
  SII_PREDIOS_EXPORT_URL,
  SII_PREDIOS_MIN_ZOOM,
  SII_PREDIOS_SERVICE_NAME,
  type SiiPrediosStatus,
} from '@/lib/sii-predios';

/**
 * Imperative Leaflet map with marker clustering.
 *
 * Renders the geolocated dataset (up to ~74k points) as native CircleMarkers
 * grouped with leaflet.markercluster. Building it imperatively (not as thousands
 * of React nodes) keeps mount fast and mobile-safe. Loaded with `ssr: false`
 * from the page, so Leaflet only ever runs in the browser.
 */

const MAP_CENTER: [number, number] = [-39.6, -72.6]; // centro-sur de Chile

// Un solo icono compartido por todos los puntos CBR: pin (gota) carmesí con
// halo blanco, de alto contraste con el mapa base. La punta (parte inferior)
// marca la coordenada, por eso iconAnchor apunta al [12, 32] del SVG 24×32.
const cbrPinIcon = L.divIcon({
  className: 'cbr-pin',
  html: cbrPinSvg(),
  iconSize: [24, 32],
  iconAnchor: [12, 32],
  popupAnchor: [0, -30],
});

export default function MapView({
  layerOpacity = DEFAULT_LAYER_OPACITY,
  points,
  showPoints = true,
  showConservadores = false,
  onConservadoresStatus,
  showProtected = false,
  showUrbanLimit = false,
  showComunas = false,
  showRedVial = false,
  showRedDrenaje = false,
  showLineasTransmision = false,
  showRedFerroviaria = false,
  showSuelos = false,
  showBioclima = false,
  bioclimaVariable = BIOCLIMA_DEFAULT_VARIABLE,
  showCatastroFruticola = false,
  showVegetacional = false,
  showHumedales = false,
  showZonificacionPrc = false,
  showZonificacionPri = false,
  onZonificacionPrcStatus,
  onZonificacionPriStatus,
  showPropiedadesRurales = false,
  showNdviVisual = false,
  showRelieve = false,
  showPaisajes = false,
  relieveModo = RELIEVE_DEFAULT_MODO,
  onRelieveStatus,
  showSiiPredios = false,
  onSiiPrediosStatus,
  onVegetacionalStatus,
  showHexbins = false,
  hexbinDestino,
  hexbinMinN,
  hexbinUnidad,
  hexbinFiltersQs = '',
  kmlLayers = [],
  basemap = DEFAULT_BASEMAP_ID,
  preferencias = PREFERENCIAS_DEFECTO,
  focus = null,
  encuadre = null,
  manifiestoTeselas = 'off',
  initialView = null,
  onViewChange,
  onRenderProgress,
  onRenderComplete,
  onSuelosStatus,
  onHumedalesStatus,
  onPropiedadesRuralesStatus,
  onNdviVisualStatus,
  selectedRuralFeature = null,
  onHexbinStatus,
  mapExportRef,
  rasterRetryNonce = 0,
  onAnalizarPredio,
  predioGeometry = null,
  fichaPredio = null,
}: {
  layerOpacity?: LayerOpacity;
  points: MapPoint[];
  /** Capa principal (~74k transacciones CBR). Apagarla deja el mapa limpio para
   * componer una vista sin transacciones (p.ej. antes de exportar a PNG). */
  showPoints?: boolean;
  /** Oficinas de los Conservadores; clic → jurisdicción resaltada. */
  showConservadores?: boolean;
  onConservadoresStatus?: (status: ConservadoresStatus) => void;
  showProtected?: boolean;
  showUrbanLimit?: boolean;
  showComunas?: boolean;
  showRedVial?: boolean;
  showRedDrenaje?: boolean;
  showLineasTransmision?: boolean;
  /** Red ferroviaria BCN: ejes referenciales con la actividad de 2016. */
  showRedFerroviaria?: boolean;
  showSuelos?: boolean;
  /** Bioclima WorldClim: imagen estática recortada a Chile, no un servicio por
   *  viewport — el raster completo pesa 25-50 KB. */
  showBioclima?: boolean;
  bioclimaVariable?: BioclimaVariable;
  showCatastroFruticola?: boolean;
  showVegetacional?: boolean;
  /** Humedales MMA: inventario nacional + urbanos declarados, PNG por viewport. */
  showHumedales?: boolean;
  /** Zonificación MINVU (plan comunal e intercomunal), PNG por viewport. */
  showZonificacionPrc?: boolean;
  showZonificacionPri?: boolean;
  onZonificacionPrcStatus?: (status: RemoteRasterStatus) => void;
  onZonificacionPriStatus?: (status: RemoteRasterStatus) => void;
  showPropiedadesRurales?: boolean;
  /** NDVI Visual: raster continuo por viewport (Sentinel-2 vía /api/ndvi/export). */
  showNdviVisual?: boolean;
  /** Relieve Copernicus GLO-30: PNG por viewport calculado en /api/relieve/export. */
  showRelieve?: boolean;
  /** «Paisajes en el tiempo»: marcadores con video. */
  showPaisajes?: boolean;
  relieveModo?: RelieveModo;
  onRelieveStatus?: (status: RemoteRasterStatus) => void;
  /** Deslindes prediales SII: PNG por viewport vía WMS del SII. */
  showSiiPredios?: boolean;
  /** Disponibilidad operacional de la capa remota de predios SII para la leyenda. */
  onSiiPrediosStatus?: (status: SiiPrediosStatus) => void;
  /** Disponibilidad operacional de la capa remota CONAF para la leyenda. */
  onVegetacionalStatus?: (status: RemoteRasterStatus) => void;
  /** Mapa de calor de valor: hexbins de $/m² agregados en Neon por viewport. */
  showHexbins?: boolean;
  /** Código de destino SII sobre el que se agrega. Obligatorio: la mediana de
   *  $/m² es 261× mayor en habitacional que en agrícola, así que una escala
   *  mezclada no dice nada (ver `docs/planes/plan-mapa-de-calor.md` §1.2). */
  hexbinDestino?: string;
  /** Mínimo de transacciones por celda para dibujarla. */
  hexbinMinN?: number;
  /** Unidad del valor por m² del mapa de calor (UF o pesos). */
  hexbinUnidad?: HexbinUnidad;
  /** Query string de los filtros activos, para que la capa agregue exactamente
   *  el mismo subconjunto que dibujan los puntos CBR. */
  hexbinFiltersQs?: string;
  kmlLayers?: KmlLayer[];
  /** Mapa base elegido en el selector (`BasemapSwitcher`). El estado vive en
   *  page.tsx para que el selector y el mapa no puedan desincronizarse. */
  basemap?: BasemapId;
  /** Etiquetas y símbolo KML, rótulos del satélite y lectura de coordenadas. */
  preferencias?: PreferenciasMapa;
  /** Resultado del geocoder: el mapa vuela ahí y deja un marcador pulsante. */
  focus?: GeocodeResult | null;
  /** Extensión a la que volar una vez por `key` (al elegir una comuna en el
   *  filtro). La misma `key` con otros puntos no vuelve a mover el mapa. */
  encuadre?: { key: number; extension: Extension } | null;
  /** Manifiesto de la capa de transacciones, leído por la página. */
  manifiestoTeselas?: ManifiestoCargador;
  /** Encuadre con que nace el mapa (permalink). Solo se lee al crear el mapa. */
  initialView?: PermalinkView | null;
  /** Se llama al terminar cada paneo o zoom, para escribir el permalink. */
  onViewChange?: (view: PermalinkView) => void;
  /** Avance del render de marcadores (procesados, total) — alimenta el loader. */
  onRenderProgress?: (processed: number, total: number) => void;
  /** Los marcadores ya están pintados en pantalla — el loader puede cerrar. */
  onRenderComplete?: () => void;
  /** Disponibilidad operacional de la capa remota de suelos para el panel UI. */
  onSuelosStatus?: (status: SuelosStatus) => void;
  /** Disponibilidad operacional de la capa remota de humedales (MMA). */
  onHumedalesStatus?: (status: HumedalesStatus) => void;
  onPropiedadesRuralesStatus?: (status: PropiedadesRuralesStatus) => void;
  /** Disponibilidad operacional del raster NDVI Visual para la leyenda. */
  onNdviVisualStatus?: (status: NdviVisualEstado) => void;
  /** Geometría exacta elegida desde el buscador de ROL CIREN. Se mantiene
   * separada del raster remoto para resaltarla sin reconstruir la cobertura. */
  selectedRuralFeature?: PropiedadRuralFeatureResponse | null;
  /** Resolución, umbral y cortes de cuantiles vigentes — alimenta la leyenda,
   *  que debe declarar sobre qué se calculó el color que se está viendo. */
  onHexbinStatus?: (status: HexbinStatus) => void;
  /** Handle al que MapView publica el método imperativo de export. La página
   *  padre (page.tsx) lo conecta al botón "Exportar PNG" de LayersControl:
   *  cuando el usuario lo pulsa, `mapExportRef.current()` rasteriza y descarga
   *  la vista actual. Se re-bindea en cada cambio de flags para que la closure
   *  capture los toggles vigentes al momento del click. */
  mapExportRef?: MutableRefObject<MapExportHandle | null>;
  /** Cada incremento es un clic en «Reintentar» de un aviso de capa: dispara
   *  `RASTER_RETRY_EVENT` y vuelven a pedir solo las capas que fallaron. */
  rasterRetryNonce?: number;
  /** «Analizar predio» de la herramienta Medir: vértices de la superficie elegida. */
  onAnalizarPredio?: (vertices: Punto[]) => void;
  /** Polígono de la ficha del predio abierta; MapView lo dibuja y lo encuadra. */
  predioGeometry?: PoligonoGeoJson | null;
  /** Ficha vigente: sus comparables CBR se dibujan en el mapa. */
  fichaPredio?: FichaPredio | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const clusterRef = useRef<L.MarkerClusterGroup | null>(null);
  // Capa de transacciones desde teselas (modo por defecto): un canvas propio en el overlayPane.
  const teselasCapaRef = useRef<TransaccionesLayer | null>(null);
  // Marcadores de un cluster construido con la capa apagada: se le entregan
  // recién cuando entra al mapa (ver el efecto de build).
  const pendingMarkersRef = useRef<{ group: L.MarkerClusterGroup; markers: L.Marker[] } | null>(null);
  const protectedRef = useRef<L.GeoJSON | null>(null);
  const urbanLimitRef = useRef<L.GeoJSON | null>(null);
  const comunasRef = useRef<L.GeoJSON | null>(null);
  const jurisdiccionRef = useRef<L.GeoJSON | null>(null);
  const redVialRef = useRef<L.GeoJSON | null>(null);
  const redDrenajeRef = useRef<L.GeoJSON | null>(null);
  const lineasTransmisionRef = useRef<L.GeoJSON | null>(null);
  const redFerroviariaRef = useRef<L.GeoJSON | null>(null);
  const suelosRef = useRef<L.ImageOverlay | null>(null);
  const bioclimaRef = useRef<L.ImageOverlay | null>(null);
  const catastroFruticolaRef = useRef<L.GeoJSON | null>(null);
  const vegetacionalRef = useRef<L.ImageOverlay | null>(null);
  const humedalesRef = useRef<L.ImageOverlay | null>(null);
  const iptPrcRef = useRef<L.ImageOverlay | null>(null);
  const iptPriRef = useRef<L.ImageOverlay | null>(null);
  const ndviVisualRef = useRef<L.ImageOverlay | null>(null);
  const relieveRef = useRef<L.ImageOverlay | null>(null);
  const paisajeRef = useRef<L.SVGOverlay | null>(null);
  const paisajeCuadroRef = useRef<CuadroEnPantalla | null>(null);
  const propiedadesRuralesRef = useRef<L.ImageOverlay | null>(null);
  const siiPrediosRef = useRef<L.ImageOverlay | null>(null);
  const propiedadRuralHighlightRef = useRef<L.GeoJSON | null>(null);
  const hexbinsRef = useRef<L.ImageOverlay | null>(null);
  const opacityRef = useRef(layerOpacity);
  // Estilo separado de la carga: ningún slider reinicia fetch/identify ni capas.
  // La ref también cubre las capas cuyo fetch termina después del ajuste.
  useEffect(() => {
    const previous = opacityRef.current;
    opacityRef.current = layerOpacity;
    // No recorrer miles de polígonos del catastro por cambiar otro raster.
    if (previous.comunas !== layerOpacity.comunas) {
      comunasRef.current?.setStyle({ fillOpacity: layerOpacity.comunas });
    }
    if (previous.catastroFruticola !== layerOpacity.catastroFruticola) {
      catastroFruticolaRef.current?.setStyle({ fillOpacity: layerOpacity.catastroFruticola });
    }
    if (previous.suelos !== layerOpacity.suelos) suelosRef.current?.setOpacity(layerOpacity.suelos);
    if (previous.bioclima !== layerOpacity.bioclima) bioclimaRef.current?.setOpacity(layerOpacity.bioclima);
    if (previous.vegetacional !== layerOpacity.vegetacional) vegetacionalRef.current?.setOpacity(layerOpacity.vegetacional);
    if (previous.humedales !== layerOpacity.humedales) humedalesRef.current?.setOpacity(layerOpacity.humedales);
    if (previous.zonificacionPrc !== layerOpacity.zonificacionPrc) iptPrcRef.current?.setOpacity(layerOpacity.zonificacionPrc);
    if (previous.zonificacionPri !== layerOpacity.zonificacionPri) iptPriRef.current?.setOpacity(layerOpacity.zonificacionPri);
    if (previous.ndviVisual !== layerOpacity.ndviVisual) ndviVisualRef.current?.setOpacity(layerOpacity.ndviVisual);
    if (previous.relieve !== layerOpacity.relieve) relieveRef.current?.setOpacity(layerOpacity.relieve);
    if (previous.propiedadesRurales !== layerOpacity.propiedadesRurales) propiedadesRuralesRef.current?.setOpacity(layerOpacity.propiedadesRurales);
    if (previous.siiPredios !== layerOpacity.siiPredios) siiPrediosRef.current?.setOpacity(layerOpacity.siiPredios);
  }, [layerOpacity]);
  // Muestras de la superficie vigente. El raster no es clicable, así que el
  // popup se resuelve buscando la celda más cercana al clic sobre esta lista.
  const hexbinSamplesRef = useRef<HexbinSamples | null>(null);
  const basemapRef = useRef<L.TileLayer | null>(null);
  // Capa de referencia (etiquetas/límites) que va sobre la ortoimagen. Vive
  // aparte del fondo porque no todos los mapas base la tienen.
  const basemapLabelsRef = useRef<L.TileLayer | null>(null);

  // Tema vigente. MapView se monta con `ssr: false`, así que leer matchMedia en
  // el inicializador es seguro (no hay render de servidor con el que
  // desincronizarse). Decide el filtro del lienzo y la rampa de la capa de
  // calor: el extremo bajo de plasma (#0d0887) desaparece contra un fondo
  // blanco, y la rampa clara de tasación se pierde sobre una ortoimagen — por
  // eso `isDarkCanvas` cuenta el satélite como lienzo oscuro aunque el sistema
  // esté en tema claro.
  const [isDark, setIsDark] = useState<boolean>(prefersDark);
  const darkCanvas = isDarkCanvas(basemap, isDark);
  const hexbinRamp: HexbinRampId = darkCanvas ? 'plasma' : 'tasacion';
  const kmlRef = useRef<Map<string, L.GeoJSON>>(new Map());
  const seenKmlIds = useRef<Set<string>>(new Set());
  /** Firma de estilo con que se dibujó cada capa KML: si cambia (color,
   *  modo, semilla, alias del popup) la capa se reconstruye. */
  const kmlStyleKeys = useRef<Map<string, string>>(new Map());
  /** Etiquetas KML en pantalla; el export las lee al momento de capturar. */
  const kmlEtiquetasRef = useRef<EtiquetasExport>({ etiquetas: [], enVista: 0 });
  const coordenadasPrefRef = useRef(preferencias.coordenadas);
  useEffect(() => {
    coordenadasPrefRef.current = preferencias.coordenadas;
  }, [preferencias.coordenadas]);

  // Callbacks de progreso en refs: el efecto del clúster no debe re-ejecutarse
  // (y reconstruir 85k marcadores) porque el padre re-creó una función.
  const onRenderProgressRef = useRef(onRenderProgress);
  const onRenderCompleteRef = useRef(onRenderComplete);
  const onSuelosStatusRef = useRef(onSuelosStatus);
  const onViewChangeRef = useRef(onViewChange);
  // Solo el valor del primer render importa: el mapa se crea una vez.
  const initialViewRef = useRef(initialView);
  const onHumedalesStatusRef = useRef(onHumedalesStatus);
  const onPropiedadesRuralesStatusRef = useRef(onPropiedadesRuralesStatus);
  const onZonificacionPrcStatusRef = useRef(onZonificacionPrcStatus);
  const onZonificacionPriStatusRef = useRef(onZonificacionPriStatus);
  const onSiiPrediosStatusRef = useRef(onSiiPrediosStatus);
  const onNdviVisualStatusRef = useRef(onNdviVisualStatus);
  const onRelieveStatusRef = useRef(onRelieveStatus);
  const onVegetacionalStatusRef = useRef(onVegetacionalStatus);
  const onHexbinStatusRef = useRef(onHexbinStatus);
  const onConservadoresStatusRef = useRef(onConservadoresStatus);
  const onAnalizarPredioRef = useRef(onAnalizarPredio);
  useEffect(() => {
    onRenderProgressRef.current = onRenderProgress;
    onRenderCompleteRef.current = onRenderComplete;
    onSuelosStatusRef.current = onSuelosStatus;
    onViewChangeRef.current = onViewChange;
    onHumedalesStatusRef.current = onHumedalesStatus;
    onZonificacionPrcStatusRef.current = onZonificacionPrcStatus;
    onZonificacionPriStatusRef.current = onZonificacionPriStatus;
    onPropiedadesRuralesStatusRef.current = onPropiedadesRuralesStatus;
    onSiiPrediosStatusRef.current = onSiiPrediosStatus;
    onNdviVisualStatusRef.current = onNdviVisualStatus;
    onRelieveStatusRef.current = onRelieveStatus;
    onVegetacionalStatusRef.current = onVegetacionalStatus;
    onHexbinStatusRef.current = onHexbinStatus;
    onConservadoresStatusRef.current = onConservadoresStatus;
    onAnalizarPredioRef.current = onAnalizarPredio;
  }, [onRenderProgress, onRenderComplete, onSuelosStatus, onViewChange, onHumedalesStatus, onPropiedadesRuralesStatus, onSiiPrediosStatus, onNdviVisualStatus, onRelieveStatus, onVegetacionalStatus, onHexbinStatus, onConservadoresStatus, onAnalizarPredio, onZonificacionPrcStatus, onZonificacionPriStatus]);

  // Publica el método de export en el ref entregado por la página. La closure
  // se re-bindea en cada cambio de flags para que la captura refleje siempre
  // el estado vigente de las capas (incluyendo el toggle recién hecho de CBR
  // para componer una vista limpia). El guard `if (exporting)` en page.tsx
  // evita re-entradas mientras una descarga está en curso.
  //
  // El caller puede pasar `{ metadata: LayerMetadataEntry[] }` para inyectar
  // un cajetín de trazabilidad legal en el PNG (filtros aplicados, fuentes de
  // las capas activas). Lo construye page.tsx al momento del click (con los
  // filtros vigentes) y lo entrega por args — esto evita reconstruir el useEffect
  // con cada keystroke en los campos de filtro.
  useEffect(() => {
    if (!mapExportRef) return;
    mapExportRef.current = async (args) => {
      const map = mapRef.current;
      if (!map) return null;
      let incompleta = false;
      // El video entra al cajetín, con la fecha del cuadro, solo si se ve en la
      // captura: el anexo PDF mueve el mapa a otro lugar.
      const conPaisaje = () => {
        const enPantalla = paisajeCuadroRef.current;
        const capa = paisajeRef.current;
        return enPantalla && capa && map.getBounds().intersects(capa.getBounds())
          ? [paisajeMetadata(enPantalla.paisaje, enPantalla.cuadro)]
          : [];
      };
      const capturar = () => exportMapToPng(map, {
        onTimeout: () => {
          incompleta = true;
        },
        showPoints,
        showProtected,
        showUrbanLimit,
        showComunas,
        showRedVial,
        showRedDrenaje,
        showLineasTransmision,
        showRedFerroviaria,
        showSuelos,
        showBioclima,
        showCatastroFruticola,
        showVegetacional,
        showHumedales,
        showZonificacionPrc,
        showZonificacionPri,
        showPropiedadesRurales,
        showNdviVisual,
        showRelieve,
        showHexbins,
        basemap,
        cluster: clusterRef.current,
        showPaisaje: conPaisaje().length > 0,
        metadata: [...(args?.metadata ?? []), ...conPaisaje()],
        mediciones: measureFixedRef.current,
        kmlEtiquetas: kmlEtiquetasRef.current,
      });
      if (args?.encuadre) {
        const canvas = await conEncuadre(map, args.encuadre, capturar);
        return incompleta ? null : canvas;
      }
      downloadCanvas(await capturar(), exportFilename());
      return null;
    };
    return () => {
      mapExportRef.current = null;
    };
  }, [
    mapExportRef,
    showPoints,
    showProtected,
    showUrbanLimit,
    showComunas,
    showRedVial,
    showRedDrenaje,
    showLineasTransmision,
    showRedFerroviaria,
    showSuelos,
    showBioclima,
    showCatastroFruticola,
    showVegetacional,
    showHumedales,
    showZonificacionPrc,
    showZonificacionPri,
    showPropiedadesRurales,
    showNdviVisual,
    showRelieve,
    showHexbins,
    basemap,
  ]);

  // Con varias capas asíncronas compartiendo el overlayPane (preferCanvas), el
  // orden de apilado debe re-imponerse tras cada mutación de capa, sin
  // importar cuál fetch resuelva último: áreas protegidas al fondo, límite
  // urbano encima, luego las capas KML del usuario, y los puntos CBR siempre
  // al frente (clicables).
  const reorderOverlays = useCallback(() => {
    // Comunas al fondo de todo (contexto), luego áreas protegidas.
    protectedRef.current?.bringToBack();
    comunasRef.current?.bringToBack();
    // NDVI Visual se hunde AQUÍ y bioclima se hunde después: como `bringToBack`
    // es absoluto (al fondo del pane), la secuencia ndvi → bioclima deja el
    // orden final bioclima | ndvi | comunas | resto. La capa va encima de la
    // superficie climática y debajo de todo vector, que es donde un ráster de
    // contexto debe estar.
    // El relieve va ENCIMA del NDVI y del bioclima: el sombreado es casi todo
    // transparente y sombrea esas superficies en vez de taparlas. Se hunde
    // antes que ellas, así queda bioclima | ndvi | relieve | comunas | resto.
    // El video de un paisaje, sobre las superficies de contexto y bajo todo
    // vector: los límites y ríos encendidos se leen encima de la imagen.
    paisajeRef.current?.bringToBack();
    relieveRef.current?.bringToBack();
    ndviVisualRef.current?.bringToBack();
    // Bioclima queda por debajo incluso de comunas: es una superficie continua
    // que cubre todo el territorio, así que sobre cualquier otra capa las
    // taparía por completo. Va justo encima del mapa base (y del NDVI Visual).
    bioclimaRef.current?.bringToBack();
    // Zonificación bajo el límite urbano; la comunal sobre la intercomunal.
    iptPriRef.current?.bringToFront();
    iptPrcRef.current?.bringToFront();
    urbanLimitRef.current?.bringToFront();
    // Catastro frutícola sobre los polígonos administrativos (los huertos
    // son el dato sustantivo de la capa: deben quedar visibles).
    vegetacionalRef.current?.bringToFront();
    // Humedales sobre la vegetación: un humedal suele ser un polígono pequeño
    // dentro de una matriz de bosque o pradera y quedaría tapado.
    humedalesRef.current?.bringToFront();
    catastroFruticolaRef.current?.bringToFront();
    propiedadesRuralesRef.current?.bringToFront();
    siiPrediosRef.current?.bringToFront();
    propiedadRuralHighlightRef.current?.bringToFront();
    // Red caminera sobre los polígonos (líneas finas, deben quedar visibles).
    redVialRef.current?.bringToFront();
    // Red de drenaje (ríos + esteros) sobre los polígonos; debajo de la red
    // caminera porque la vial suele tener jerarquía de trazo más visible.
    redDrenajeRef.current?.bringToFront();
    // Vías férreas sobre caminos y cauces (cruzan ambos), bajo la red eléctrica.
    redFerroviariaRef.current?.bringToFront();
    // Infraestructura eléctrica sobre las redes de contexto; KML y CBR siguen
    // al frente como capas operativas del perito.
    lineasTransmisionRef.current?.bringToFront();
    // El mapa de calor va sobre todas las capas de contexto (es la lectura
    // principal cuando está encendido) pero debajo del KML del perito y de los
    // puntos CBR, que deben seguir siendo clicables.
    hexbinsRef.current?.bringToFront();
    // Jurisdicción del Conservador seleccionado: sobre el contexto y el mapa
    // de calor (es la respuesta a un clic deliberado), bajo el KML del perito.
    jurisdiccionRef.current?.bringToFront();
    for (const layer of kmlRef.current.values()) layer.bringToFront();
    clusterRef.current?.bringToFront();
    teselasCapaRef.current?.bringToFront();
  }, []);

  // Initialize the map once.
  useEffect(() => {
    if (mapRef.current || !containerRef.current) return;
    const container = containerRef.current;
    const start = initialViewRef.current;
    const map = L.map(container, {
      center: start ? [start.lat, start.lng] : MAP_CENTER,
      zoom: start?.zoom ?? 7,
      minZoom: MAP_MIN_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
      maxBounds: MAP_BOUNDS,
      // 1 = borde rígido: el mapa no se estira fuera del límite y rebota.
      maxBoundsViscosity: 1,
      preferCanvas: true,
      scrollWheelZoom: true,
      // Rueda del ratón: con los valores por defecto (zoomSnap 1,
      // wheelPxPerZoomLevel 60) CUALQUIER muesca salta un nivel entero (×2 de
      // escala): ScrollWheelZoom._performZoom redondea hacia arriba
      // (`Math.ceil(d3 / snap)`) y el scroll rápido acumula varios niveles por
      // ventana de 40 ms. Google Earth avanza ~0,5 nivel por muesca (medido
      // con Playwright: ×1,41-1,48 de altitud). Con zoomSnap 0.25 (cuartos de
      // nivel, como ya usa /estado) + 100 px por nivel, la muesca queda en 0,5
      // nivel (×1,41) y el scroll sostenido en ~1 nivel por ventana, la mitad
      // que antes. El permalink y la escalera del mapa de calor redondean a
      // entero por su lado, así que la URL y las celdas no cambian.
      zoomSnap: 0.25,
      wheelPxPerZoomLevel: 100,
    });
    // El mapa base lo monta el efecto de abajo, que también reacciona al
    // selector: así hay una sola ruta de código que crea capas de tiles.
    L.control.scale({ position: 'bottomleft', imperial: false }).addTo(map);
    // Escala numérica junto a la barra (la cita el informe de tasación). Es la
    // del centro del mapa a 96 ppp: la barra gráfica sigue siendo la referencia
    // y el número la acompaña (ver src/lib/medicion.ts).
    const escala = L.DomUtil.create('div', 'sig-escala-numerica', map.getContainer()
      .querySelector<HTMLElement>('.leaflet-control-scale') ?? map.getContainer());
    escala.title = 'Escala numérica en el centro del mapa (pantalla a 96 ppp)';
    const pintarEscala = () => {
      escala.textContent = formatoEscala(map.getCenter().lat, map.getZoom());
    };
    pintarEscala();
    map.on('zoomend moveend', pintarEscala);

    // Lectura de coordenadas del cursor, como la barra de estado de Google Earth
    // Pro: una sola línea al pie del mapa, a la izquierda de la atribución, con
    // lat/long decimales, sexagesimales y UTM (así vienen los deslindes y las
    // coordenadas del Conservador). No es un L.Control: los controles se apilan
    // en vertical en su esquina y la lectura quedaba como tarjeta sobre la
    // atribución; aquí comparte su renglón. Se escribe el DOM directo (no estado
    // de React) y a lo más una vez por cuadro: mousemove dispara decenas de veces
    // por segundo. Sin cursor (pantallas táctiles) queda oculta.
    const coordenadas = L.DomUtil.create('div', 'sig-coordenadas', container);
    coordenadas.setAttribute('aria-hidden', 'true');
    coordenadas.hidden = true;
    let cuadro = 0;
    const pintarCoordenadas = (latlng: L.LatLng) => {
      const lng = L.Util.wrapNum(latlng.lng, [-180, 180], true);
      const l = lecturaCursor(latlng.lat, lng);
      // El ancho de la atribución cambia con las capas encendidas: se mide en
      // cada pintado para que la lectura nunca se le monte encima.
      const atribucion = container.querySelector<HTMLElement>('.leaflet-control-attribution');
      coordenadas.style.right = `${(atribucion?.offsetWidth ?? 0) + 12}px`;
      const modo = coordenadasPrefRef.current;
      const decimales = `<span><i>lat</i> ${l.latitud}</span><span><i>long</i> ${l.longitud}</span>`;
      // La clase `-gms` la esconde en pantallas angostas; elegida sola, no.
      coordenadas.innerHTML = {
        todas: `${decimales}<span class="sig-coordenadas-gms">${l.gms}</span><span>${l.utm}</span>`,
        decimales,
        sexagesimales: `<span>${l.gms}</span>`,
        utm: `<span>${l.utm}</span>`,
      }[modo];
      coordenadas.hidden = false;
    };
    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      cancelAnimationFrame(cuadro);
      cuadro = requestAnimationFrame(() => pintarCoordenadas(e.latlng));
    });
    map.on('mouseout', () => {
      cancelAnimationFrame(cuadro);
      coordenadas.hidden = true;
    });
    // Permalink: cada encuadre final sube a la página, que lo escribe en la URL.
    // `moveend` (no `move`) y con longitud normalizada: un mapa que dio la
    // vuelta al mundo no debe producir -433°.
    map.on('moveend', () => {
      const center = map.getCenter();
      onViewChangeRef.current?.({
        lat: center.lat,
        lng: L.Util.wrapNum(center.lng, [-180, 180], true),
        zoom: map.getZoom(),
      });
    });
    mapRef.current = map;

    // The layer sidebar is an in-flow 320 px dock: opening or closing it
    // changes this container's size WITHOUT a window resize, and Leaflet would
    // keep projecting with the old width (tiles offset, clicks landing on the
    // wrong spot, controls overlapping). A ResizeObserver on the container is
    // the generic fix — it also covers the mobile drawer, viewport changes and
    // devtools docking. `pan: true` keeps the geographic center stable while
    // the viewport widens/narrows; `animate: false` avoids a visible slide.
    let disposed = false;
    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !mapRef.current) return;
      mapRef.current.invalidateSize({ pan: true, animate: false });
    });
    resizeObserver.observe(container);

    const kmlById = kmlRef.current;
    const kmlKeys = kmlStyleKeys.current;
    const seenIds = seenKmlIds.current;
    return () => {
      // Stop the observer FIRST: a callback queued after `map.remove()` would
      // call invalidateSize() on a destroyed map.
      disposed = true;
      resizeObserver.disconnect();
      cancelAnimationFrame(cuadro);
      // No es un control de Leaflet: map.remove() no lo retira, y en un remontaje
      // (StrictMode en desarrollo) quedaría un renglón huérfano encima del nuevo.
      coordenadas.remove();
      map.remove();
      mapRef.current = null;
      clusterRef.current = null;
      protectedRef.current = null;
      urbanLimitRef.current = null;
      comunasRef.current = null;
      jurisdiccionRef.current = null;
      redVialRef.current = null;
      redDrenajeRef.current = null;
      lineasTransmisionRef.current = null;
      redFerroviariaRef.current = null;
      suelosRef.current = null;
      catastroFruticolaRef.current = null;
      vegetacionalRef.current = null;
      humedalesRef.current = null;
      iptPrcRef.current = null;
      iptPriRef.current = null;
      ndviVisualRef.current = null;
      relieveRef.current = null;
      propiedadesRuralesRef.current = null;
      siiPrediosRef.current = null;
      propiedadRuralHighlightRef.current = null;
      hexbinsRef.current = null;
      basemapRef.current = null;
      basemapLabelsRef.current = null;
      kmlById.clear();
      kmlKeys.clear();
      seenIds.clear();
    };
  }, []);

  // Mapa base seleccionado. Se reemplaza la capa de tiles completa (no basta
  // con `setUrl`: cambian atribución, subdominios y zoom nativo). El fondo
  // siempre vuelve al fondo del apilado — `reorderOverlays` no lo toca porque
  // vive en el tilePane, bajo todos los overlays.
  //
  // `maxNativeZoom` por capa con un `maxZoom` común (MAP_MAX_ZOOM, z22) es lo
  // que evita el viewport en blanco al pasar de una base con z19 a
  // OpenTopoMap, que se acaba en z17, y al acercarse más allá de z19: Leaflet
  // reescala el último nivel disponible.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const def = getBasemap(basemap);

    if (basemapRef.current) {
      map.removeLayer(basemapRef.current);
      basemapRef.current = null;
    }

    if (def.url) {
      const opciones: L.TileLayerOptions = {
        attribution: def.attribution,
        subdomains: def.subdomains ?? 'abc',
        maxZoom: MAP_MAX_ZOOM,
        maxNativeZoom: def.maxNativeZoom,
        crossOrigin: 'anonymous',
      };
      // Ortoimagen: donde no hay tile a este zoom, amplía el padre en vez de
      // mostrar «Map data not yet available» (ver lib/tile-fallback.ts).
      basemapRef.current = (
        def.fallback ? new FallbackTileLayer(def.url, opciones) : L.tileLayer(def.url, opciones)
      ).addTo(map);
    }
  }, [basemap]);

  // Rótulos y límites sobre la ortoimagen. Efecto aparte y posterior al del
  // fondo: apagarlos no vuelve a pedir la imagen, y quedan siempre encima.
  useEffect(() => {
    const map = mapRef.current;
    const def = getBasemap(basemap);
    if (!map || !def.overlayUrl || !preferencias.rotulosSatelite) return;
    const rotulos = L.tileLayer(def.overlayUrl, {
      maxZoom: MAP_MAX_ZOOM,
      maxNativeZoom: def.maxNativeZoom,
      crossOrigin: 'anonymous',
    }).addTo(map);
    basemapLabelsRef.current = rotulos;
    return () => {
      rotulos.remove();
      if (basemapLabelsRef.current === rotulos) basemapLabelsRef.current = null;
    };
  }, [basemap, preferencias.rotulosSatelite]);

  // El tema del mapa base sigue al del sistema en vivo. No se recrea la capa
  // de tiles: el look lo da un filtro CSS sobre `.leaflet-tile-pane` (ver
  // `lib/basemap.ts` y globals.css), así que basta con reflejar el tema en el
  // atributo `data-basemap` del contenedor y en la rampa de la capa de calor.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => setIsDark(media.matches);
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);

  // Mount/unmount the already-built cluster layer based on visibility. El efecto
  // de build de abajo siempre construye y puebla el cluster (para que el
  // pipeline de progreso del render siga alimentando al RetroLoader aunque la
  // capa esté oculta al boot), y asigna clusterRef; éste sólo añade o quita el
  // cluster del mapa cuando showPoints cambia. Los ~74k marcadores se conservan
  // entre toggles: nada se reconstruye.
  // Capa de teselas (PMTiles, modo por defecto): mientras está pendiente o
  // activa reemplaza al cluster; si su manifiesto falla, vuelve el cluster.
  const teselas = useTransaccionesTiles({
    manifiesto: manifiestoTeselas,
    mapRef,
    capaRef: teselasCapaRef,
    showPoints,
    filtrosQs: hexbinFiltersQs,
    reorderOverlays,
  });
  const sinCluster = teselas.estado === 'pendiente' || teselas.estado === 'activa';

  useEffect(() => {
    const map = mapRef.current;
    const cluster = clusterRef.current;
    if (!map || !cluster) return;
    if (showPoints && !sinCluster && !map.hasLayer(cluster)) {
      map.addLayer(cluster);
      const pending = pendingMarkersRef.current;
      if (pending?.group === cluster) {
        pendingMarkersRef.current = null;
        cluster.addLayers(pending.markers);
      }
      reorderOverlays();
    } else if ((!showPoints || sinCluster) && map.hasLayer(cluster)) {
      map.removeLayer(cluster);
    }
  }, [showPoints, sinCluster, reorderOverlays]);

  // Rebuild the cluster layer whenever the filtered points change. La visibilidad
  // (showPoints) la maneja el efecto de arriba — éste sólo reconstruye los
  // marcadores y decide si el grupo recién construido se adjunta al mapa según
  // el valor de showPoints vigente al momento del build.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (sinCluster) {
      // La capa de teselas dibuja por su cuenta: aquí solo se cierra el loader
      // de arranque cuando llegan los datos (no hay 74k marcadores que esperar).
      if (points.length > 0) queueMicrotask(() => onRenderCompleteRef.current?.());
      return;
    }

    // markercluster no expone cómo cancelar el procesamiento por chunks de
    // addLayers (su setTimeout interno se re-agenda solo). Si el efecto se
    // limpia a mitad de carga (StrictMode, cambio de filtros), ese timer sigue
    // corriendo con this._map ya null y revienta en _addLayer (getMinZoom).
    // `cancelled` silencia el progreso y el no-op de _addLayer (en el cleanup)
    // vuelve inofensivas las iteraciones restantes.
    let cancelled = false;

    const group = L.markerClusterGroup({
      chunkedLoading: true,
      chunkInterval: 120,
      chunkDelay: 20,
      maxClusterRadius: 65,
      // Desde z18 cada punto se dibuja individual en su coordenada exacta. Con
      // el default (null) el radio de 65 px agrupa en TODOS los zooms, así que
      // dos lotes contiguos a ~8 m (36 px a z19) quedaban en un solo clúster
      // aunque el mapa estuviera al máximo. Bajo z18 el cluster sigue
      // despejando el mapa; a z18 la separación (≈18 px) ya distingue los pines.
      disableClusteringAtZoom: 18,
      // Sin polígonos de cobertura al pasar el mouse (interferían con la
      // lectura del mapa) y sin el azul por defecto de Leaflet en las patas
      // de spiderfy: todo el clúster habla el mismo carmesí de los pines.
      showCoverageOnHover: false,
      spiderLegPolylineOptions: {
        weight: 1.5,
        color: CBR_POINT_COLOR,
        opacity: 0.55,
      },
      // Anillo monocromático sin número visible. `iconAnchor` es exactamente
      // la mitad de `boxSize` para que el centro del anillo caiga sobre el
      // centroide real del clúster (el SVG ya reserva el padding del halo).
      iconCreateFunction: (cluster: L.MarkerCluster) => {
        const { html, boxSize } = cbrClusterSvg(cluster.getChildCount());
        return L.divIcon({
          html,
          className: 'cbr-cluster-icon',
          iconSize: [boxSize, boxSize],
          iconAnchor: [boxSize / 2, boxSize / 2],
        });
      },
      // animate:false evita el requestAnimFrame de transición de clusters, cuyo
      // callback diferido corría tras el desmontaje (StrictMode) sobre un mapa
      // ya destruido → «Cannot read properties of null (getMinZoom)». Además es
      // más liviano con ~74k puntos.
      animate: false,
      chunkProgress(processed: number, total: number) {
        if (cancelled) return;
        onRenderProgressRef.current?.(processed, total);
        // markercluster llama a chunkProgress(0, 0, …) cuando addLayers[]
        // recibe un array vacío (p.ej. el primer mount de StrictMode mientras
        // /api/points aún no resolvió). `processed >= total` se cumple para
        // (0, 0) y disparaba el cierre del loader sin markers en pantalla.
        // Gateamos con total > 0 (equivalente a processed > 0) para exigir
        // que realmente hubo algo que procesar.
        if (processed >= total && total > 0) {
          // markercluster ejecuta el callback de chunkProgress *antes* de las
          // llamadas síncronas que anexan los clusters al map pane
          // (_refreshClustersIcons + _recursivelyAddChildrenToMap). Un doble
          // rAF aquí (~32 ms) compensa en CPUs rápidas pero puede quedarse
          // corto cuando el hilo principal está recién saliendo del decode
          // JSON y todavía hay layout pendiente para ~65+ íconos recién
          // creados: el loader cierra y el mapa sigue en blanco.
          //
          // Diferimos a una microtask (corre al final del tick actual, justo
          // después del sync DOM work que el markercluster aún tiene por
          // hacer) y luego encadenamos dos rAFs para garantizar paint. Si la
          // cleanup del efecto marcó `cancelled`, los callbacks descartan.
          queueMicrotask(() => {
            if (cancelled) return;
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                if (cancelled) return;
                onRenderCompleteRef.current?.();
              }),
            );
          });
        }
      },
    });

    const markers = points.map((p) => {
      const marker = L.marker([p.lat, p.lng], { icon: cbrPinIcon });
      // Contenido diferido: Leaflet llama a la función al abrir el popup, en
      // vez de armar ~108k strings HTML durante la carga (caro en Android).
      marker.bindPopup(() => buildPopup(p));
      return marker;
    });

    // El grupo debe estar en el mapa ANTES de addLayers: solo así markercluster
    // procesa por chunks (sin congelar el hilo principal ~3,5 s con 85k puntos)
    // y emite chunkProgress. Si la capa está oculta al construir, NO se llama
    // a addLayers: fuera del mapa markercluster hace `hasLayer` lineal por
    // cada marcador sobre `_needsClustering` — O(n²), ~35 s de hilo principal
    // congelado con 85k puntos al abrir un enlace sin `puntos`. Los marcadores
    // quedan pendientes y el efecto de visibilidad los entrega (por chunks)
    // cuando la capa se enciende.
    if (showPoints) {
      map.addLayer(group);
      if (markers.length > 0) group.addLayers(markers);
    } else if (markers.length > 0) {
      pendingMarkersRef.current = { group, markers };
    }
    // Importante: cuando `points` aún es [] (primer mount antes de que el
    // fetch de /api/points resuelva, o el doble mount de StrictMode) NO
    // disparamos onRenderComplete: el loader debe esperar a los markers
    // reales. El catch del fetch en page.tsx cierra el loader si la red
    // falla; si los datos son legítimamente vacíos, el boot ya terminó y
    // handleRenderComplete es un no-op por booting.current=false.
    clusterRef.current = group;
    reorderOverlays();

    // Cleanup: si esta corrida todavía es la "viva" y el grupo está en el mapa
    // (visible), lo quitamos. La ref se libera para que el próximo ciclo
    // (filtros nuevos o toggle) asigne una nueva. Sin esto, el doble montaje
    // de StrictMode deja clusterRef apuntando a un grupo cuyo mapa ya fue
    // destruido, y el removeLayer del siguiente ciclo llama a getMinZoom()
    // sobre un _map null (los marcadores divIcon recalculan la grilla de zoom
    // al removerse, a diferencia de los circleMarker de canvas).
    return () => {
      cancelled = true;
      // Neutraliza los chunks pendientes del grupo saliente: sin mapa,
      // _addLayer dereferencia this._map.getMinZoom() y lanza TypeError.
      (group as unknown as { _addLayer: () => void })._addLayer = () => {};
      // Y el cierre del último chunk, que agrega los clusters al mapa con el
      // mismo getMinZoom(). Hoy se alcanza al remontar con los puntos ya en
      // memoria (caché de useCbrData al volver de /privacidad o /estado):
      // en StrictMode el primer montaje ya trae datos y se limpia a medio
      // procesar.
      const top = (group as unknown as {
        _topClusterLevel?: { _recursivelyAddChildrenToMap: () => void };
      })._topClusterLevel;
      if (top) top._recursivelyAddChildrenToMap = () => {};
      if (pendingMarkersRef.current?.group === group) pendingMarkersRef.current = null;
      if (clusterRef.current === group) {
        if (mapRef.current?.hasLayer(group)) {
          mapRef.current.removeLayer(group);
        }
        clusterRef.current = null;
      }
    };
    // showPoints se lee solo para decidir si se añade el grupo al mapa;
    // la visibilidad la gobierna el efecto de toggle de arriba, y NO queremos
    // reconstruir 74k markers cada vez que se apaga la capa para componer una
    // vista limpia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, reorderOverlays, sinCluster]);

  // Protected areas layer — official MMA / Registro Nacional de Áreas
  // Protegidas (RNAP), CC0. Styled per legal category, generated by
  // scripts/build-protected-areas.mjs.
  useStaticGeoJsonLayer<ProtectedAreaProps>({
    mapRef,
    layerRef: protectedRef,
    show: showProtected,
    url: '/data/areas-protegidas.geojson',
    onAdd: reorderOverlays,
    options: () => ({
      style(feature?: Feature<Geometry, ProtectedAreaProps>) {
        const color = categoryColor(feature?.properties?.designacion_ap);
        return {
          color,
          fillColor: color,
          fillOpacity: 0.2,
          weight: 1.2,
          opacity: 0.85,
          smoothFactor: 0.5,
        };
      },
      // Sin popup propio: el clic lo responde la consulta integrada del punto.
    }),
  });

  // Límite urbano — polígonos de Planes Reguladores Comunales del MINVU,
  // generado por scripts/build-urban-limit.mjs. Un solo estilo (ámbar) para
  // distinguir suelo urbano normado del resto (rural).
  useStaticGeoJsonLayer<UrbanLimitProps>({
    mapRef,
    layerRef: urbanLimitRef,
    show: showUrbanLimit,
    url: '/data/limite-urbano.geojson',
    onAdd: reorderOverlays,
    options: () => ({
      style: URBAN_LIMIT_STYLE,
      // Sin popup propio: el clic lo responde la consulta integrada del punto.
    }),
  });

  // Límites comunales — División Político-Administrativa 2023 (SUBDERE,
  // geoportal.cl), generado por scripts/build-comunas.mjs. Capa de contexto:
  // línea discontinua gris pizarra al fondo del apilado, clicable para
  // consultar comuna/provincia/región/CUT.
  useStaticGeoJsonLayer<ComunaProps>({
    mapRef,
    layerRef: comunasRef,
    show: showComunas,
    url: '/data/limites-comunales.geojson',
    // Compartido con la jurisdicción de los Conservadores: un solo parseo.
    cached: true,
    onAdd: reorderOverlays,
    options: () => ({
      // Relleno pastel translúcido distinto por comuna (mapa político),
      // manteniendo el borde pizarra discontinuo de límite administrativo.
      style(feature?: Feature<Geometry, ComunaProps>) {
        return {
          ...COMUNAS_STYLE,
          fillOpacity: opacityRef.current.comunas,
          fillColor: comunaFillColor(feature?.properties?.CUT_COM),
        };
      },
      // Sin popup propio: el clic lo responde la consulta integrada del punto.
    }),
  });

  // Red caminera — Red Vial Nacional de la Dirección de Vialidad (MOP,
  // mapas.mop.cl), generado por scripts/build-red-vial.mjs. Líneas violeta con
  // jerarquía por clasificación funcional; tooltip al pasar el mouse con la
  // toponimia oficial y el ROL (que suelen diferir de Google/OSM), popup con
  // el detalle completo del tramo.
  useStaticGeoJsonLayer<RedVialProps>({
    mapRef,
    layerRef: redVialRef,
    show: showRedVial,
    url: '/data/red-vial.geojson',
    onAdd: reorderOverlays,
    options: () => ({
      style(feature?: Feature<Geometry, RedVialProps>) {
        const group = ROAD_CLASS_GROUPS[roadClassGroup(feature?.properties?.CLASIFICACION)];
        return {
          color: group.color,
          weight: group.weight,
          opacity: 0.85,
          smoothFactor: 1,
        };
      },
      onEachFeature(feature, featureLayer) {
        featureLayer.bindPopup(buildRedVialPopup(feature.properties), { maxWidth: 300 });
        const name = feature.properties.NOMBRE_CAMINO;
        const rol = feature.properties.ROL;
        if (name || rol) {
          featureLayer.bindTooltip(
            `${esc(name ?? '')}${name && rol ? ' · ' : ''}${rol ? `ROL ${esc(rol)}` : ''}`,
            { sticky: true, direction: 'top', opacity: 0.92 },
          );
        }
      },
    }),
  });

  // Red de drenaje — ríos y esteros de la DGA (Banco Nacional de Aguas, MOP),
  // generado por scripts/build-red-drenaje.mjs. ~35k polylines nacionales con
  // el nombre oficial DGA (suele diferir del de Google/OSM), código de cuenca
  // BNA y jerarquía visual por tipo (ríos = línea más oscura y gruesa;
  // esteros = línea más clara y fina). El campo `tipo` del GeoJSON fue
  // inyectado por el ETL para distinguir origen sin parsear el TIPO textual.
  useStaticGeoJsonLayer<RedDrenajeProps>({
    mapRef,
    layerRef: redDrenajeRef,
    show: showRedDrenaje,
    url: '/data/red-drenaje.geojson',
    onAdd: reorderOverlays,
    options: () => ({
      style(feature?: Feature<Geometry, RedDrenajeProps>) {
        const group = DRENAJE_TYPE_GROUPS[drenajeType(feature?.properties)];
        return {
          color: group.color,
          weight: group.weight,
          opacity: 0.85,
          smoothFactor: 1,
        };
      },
      onEachFeature(feature, featureLayer) {
        featureLayer.bindPopup(buildRedDrenajePopup(feature.properties), { maxWidth: 280 });
        const name = feature.properties.NOMBRE;
        if (name) {
          featureLayer.bindTooltip(esc(name), {
            sticky: true,
            direction: 'top',
            opacity: 0.92,
          });
        }
      },
    }),
  });

  // Líneas de transmisión — ejes cartográficos oficiales de IDE Energía
  // (Ministerio de Energía, geometría CEN). Color y grosor por tensión nominal.
  // No se derivan buffers ni se presentan estas líneas como servidumbres.
  useStaticGeoJsonLayer<LineaTransmisionProps>({
    mapRef,
    layerRef: lineasTransmisionRef,
    show: showLineasTransmision,
    url: '/data/lineas-transmision.geojson',
    onAdd: reorderOverlays,
    options: () => ({
      style(feature?: Feature<Geometry, LineaTransmisionProps>) {
        const group = TENSION_GROUPS[tensionGroup(feature?.properties?.TENSION_KV)];
        const estado = feature?.properties?.ESTADO?.toUpperCase() ?? '';
        return {
          color: group.color,
          weight: group.weight,
          opacity: 0.88,
          smoothFactor: 1,
          dashArray: estado.includes('OPERACION') ? undefined : '6 4',
        };
      },
      onEachFeature(feature, featureLayer) {
        featureLayer.bindPopup(buildLineaTransmisionPopup(feature.properties), { maxWidth: 340 });
        const name = feature.properties.TRAMO || feature.properties.NOMBRE || 'Línea de transmisión';
        const tension = Number(feature.properties.TENSION_KV);
        const tensionLabel = Number.isFinite(tension) && tension > 0 ? ` · ${tension.toLocaleString('es-CL')} kV` : '';
        featureLayer.bindTooltip(`${esc(name)}${tensionLabel}`, {
          sticky: true,
          direction: 'top',
          opacity: 0.92,
        });
      },
    }),
  });

  // Red ferroviaria — ejes referenciales de la BCN (edición 2019). Trazo
  // continuo si el tramo estaba activo en 2016, discontinuo si no o sin dato.
  // No representa la faja vía ni el dominio de EFE.
  useStaticGeoJsonLayer<RedFerroviariaProps>({
    mapRef,
    layerRef: redFerroviariaRef,
    show: showRedFerroviaria,
    url: '/data/red-ferroviaria.geojson',
    onAdd: reorderOverlays,
    options: () => ({
      style(feature?: Feature<Geometry, RedFerroviariaProps>) {
        const group = ACTIVIDAD_GROUPS[actividadGroup(feature?.properties?.Activ_2016)];
        return {
          color: group.color,
          weight: group.weight,
          opacity: 0.9,
          smoothFactor: 1,
          dashArray: group.dashArray,
        };
      },
      onEachFeature(feature, featureLayer) {
        featureLayer.bindPopup(buildRedFerroviariaPopup(feature.properties), { maxWidth: 300 });
        const group = ACTIVIDAD_GROUPS[actividadGroup(feature.properties.Activ_2016)];
        featureLayer.bindTooltip(`Línea férrea · ${group.label.toLowerCase()}`, {
          sticky: true,
          direction: 'top',
          opacity: 0.92,
        });
      },
    }),
  });

  // Catastro Frutícola (CIREN-ODEPA, IDE Minagri) — polígonos de productores
  // frutícolas por región. ETL estático (scripts/build-catastro-fruticola.mjs):
  // los 14 sublayers del grupo PRODUCTORES FRUTÍCOLAS se concatenan y
  // simplifican en una sola pasada de mapshaper. Color por especie
  // predominante (especie_01), con relleno translúcido y borde del mismo
  // tono. Es la única capa que puede tener >100k features: igual que las
  // áreas protegidas, se monta sobre L.geoJSON (canvas renderer del mapa) y
  // se estiliza por feature — la simplificación al 1,5 % ya rebajó la
  // geometría al nivel manejable del navegador.
  useStaticGeoJsonLayer<CatastroFruticolaProps>({
    mapRef,
    layerRef: catastroFruticolaRef,
    show: showCatastroFruticola,
    url: '/data/catastro-fruticola.geojson',
    onAdd: reorderOverlays,
    options: () => ({
      style(feature?: Feature<Geometry, CatastroFruticolaProps>) {
        const color = especieColor(feature?.properties?.especie_01);
        return {
          color,
          fillColor: color,
          fillOpacity: opacityRef.current.catastroFruticola,
          weight: 0.8,
          opacity: 0.85,
          smoothFactor: 0.6,
        };
      },
      // Sin popup propio: el clic lo responde la consulta integrada del punto.
    }),
  });

  useConservadoresLayer({
    mapRef, show: showConservadores, highlightRef: jurisdiccionRef,
    onStatusRef: onConservadoresStatusRef, reorderOverlays,
  });

  const paisajes = usePaisajesLayer({ mapRef, show: showPaisajes });

  useHexbinLayer({ mapRef, hexbinsRef, hexbinSamplesRef, showHexbins, hexbinDestino, hexbinMinN, hexbinUnidad, hexbinFiltersQs, hexbinRamp, onHexbinStatusRef, reorderOverlays });

  // Capas remotas pedidas como UNA imagen por vista a un proxy ArcGIS. Mismo
  // ciclo para las cuatro (ver `useViewportRaster`): una petición solo si la
  // vista cambió de celda, 429 con reintento propio, sin imagen vieja.
  useViewportRaster({
    mapRef, overlayRef: vegetacionalRef, show: showVegetacional,
    exportUrl: VEGETACIONAL_EXPORT_URL, minZoom: VEGETACIONAL_MIN_ZOOM, serviceName: VEGETACIONAL_SERVICE_NAME,
    attribution: 'CONAF · Recursos vegetacionales', opacity: () => opacityRef.current.vegetacional,
    onStatusRef: onVegetacionalStatusRef, reorderOverlays,
  });

  useNdviVisualLayer({ mapRef, ndviVisualRef, showNdviVisual, opacityRef, onNdviVisualStatusRef, reorderOverlays });

  useEffect(() => {
    if (rasterRetryNonce > 0) mapRef.current?.fire(RASTER_RETRY_EVENT);
  }, [rasterRetryNonce]);

  useBioclimaLayer({ mapRef, bioclimaRef, showBioclima, bioclimaVariable, opacityRef, reorderOverlays });

  useViewportRaster({
    mapRef, overlayRef: suelosRef, show: showSuelos,
    exportUrl: SUELOS_EXPORT_URL, minZoom: SUELOS_MIN_ZOOM, serviceName: SUELOS_SERVICE_NAME,
    attribution: 'CIREN · Estudios Agrológicos', opacity: () => opacityRef.current.suelos,
    onStatusRef: onSuelosStatusRef, reorderOverlays,
  });

  useViewportRaster({
    mapRef, overlayRef: humedalesRef, show: showHumedales,
    exportUrl: HUMEDALES_EXPORT_URL, minZoom: HUMEDALES_MIN_ZOOM, serviceName: HUMEDALES_SERVICE_NAME,
    attribution: 'MMA · Humedales', opacity: () => opacityRef.current.humedales,
    onStatusRef: onHumedalesStatusRef, reorderOverlays,
  });

  useViewportRaster({
    mapRef, overlayRef: iptPrcRef, show: showZonificacionPrc,
    exportUrl: iptExportUrl('comunal'), minZoom: IPT_MIN_ZOOM.comunal, serviceName: IPT_SERVICE_NAME,
    attribution: 'MINVU · Zonificación PRC', opacity: () => opacityRef.current.zonificacionPrc,
    onStatusRef: onZonificacionPrcStatusRef, reorderOverlays,
  });

  useViewportRaster({
    mapRef, overlayRef: iptPriRef, show: showZonificacionPri,
    exportUrl: iptExportUrl('intercomunal'), minZoom: IPT_MIN_ZOOM.intercomunal, serviceName: IPT_SERVICE_NAME,
    attribution: 'MINVU · PRI/PRM', opacity: () => opacityRef.current.zonificacionPri,
    onStatusRef: onZonificacionPriStatusRef, reorderOverlays,
  });

  useViewportRaster({
    mapRef, overlayRef: relieveRef, show: showRelieve,
    exportUrl: `${RELIEVE_EXPORT_URL}?modo=${relieveModo}`, minZoom: RELIEVE_MIN_ZOOM,
    serviceName: RELIEVE_SERVICE_NAME, attribution: 'Copernicus WorldDEM-30 © DLR e.V., © Airbus DS',
    opacity: () => opacityRef.current.relieve,
    onStatusRef: onRelieveStatusRef, reorderOverlays,
  });

  useLocateControl({ mapRef });

  // «Medir»: se apila sobre «Ir a mi ubicación». Mientras está activa, la
  // consulta integrada no dispara (los clics son vértices).
  const measureActiveRef = useRef(false);
  const measureFixedRef = useRef<MedicionFijada[]>([]);
  useMeasureControl({
    mapRef, activeRef: measureActiveRef, fixedRef: measureFixedRef, onAnalizarRef: onAnalizarPredioRef,
  });
  useFichaPredioLayer({ mapRef, geometry: predioGeometry, ficha: fichaPredio });

  // Consulta integrada del punto: un solo clic, un solo popup con lo que cada
  // capa activa sabe de ese lugar. Las banderas viajan en una ref para que
  // encender o apagar una capa no vuelva a registrar el manejador.
  const pointQueryFlagsRef = useRef<PointQueryFlags>({
    humedales: showHumedales,
    zonificacionPrc: showZonificacionPrc,
    zonificacionPri: showZonificacionPri,
    relieve: showRelieve,
    suelos: showSuelos,
    vegetacional: showVegetacional,
    propiedadesRurales: showPropiedadesRurales,
    hexbins: showHexbins,
  });
  useEffect(() => {
    pointQueryFlagsRef.current = {
      humedales: showHumedales,
      zonificacionPrc: showZonificacionPrc,
      zonificacionPri: showZonificacionPri,
      relieve: showRelieve,
      suelos: showSuelos,
      vegetacional: showVegetacional,
      propiedadesRurales: showPropiedadesRurales,
      hexbins: showHexbins,
    };
  }, [showHumedales, showZonificacionPrc, showZonificacionPri, showRelieve, showSuelos, showVegetacional, showPropiedadesRurales, showHexbins]);
  usePointQuery({
    mapRef,
    flagsRef: pointQueryFlagsRef,
    measureActiveRef,
    layers: { protectedRef, urbanLimitRef, comunasRef, catastroFruticolaRef, hexbinSamplesRef },
  });

  useViewportRaster({
    mapRef, overlayRef: propiedadesRuralesRef, show: showPropiedadesRurales,
    exportUrl: PROPIEDADES_RURALES_EXPORT_URL, minZoom: PROPIEDADES_RURALES_MIN_ZOOM,
    serviceName: PROPIEDADES_RURALES_SERVICE_NAME, attribution: PROPIEDADES_RURALES_ATTRIBUTION,
    opacity: () => opacityRef.current.propiedadesRurales,
    onStatusRef: onPropiedadesRuralesStatusRef, reorderOverlays,
  });

  useViewportRaster({
    mapRef, overlayRef: siiPrediosRef, show: showSiiPredios,
    exportUrl: SII_PREDIOS_EXPORT_URL, minZoom: SII_PREDIOS_MIN_ZOOM,
    serviceName: SII_PREDIOS_SERVICE_NAME, attribution: SII_PREDIOS_ATTRIBUTION,
    opacity: () => opacityRef.current.siiPredios,
    onStatusRef: onSiiPrediosStatusRef, reorderOverlays,
  });

  // Resultado seleccionado por ROL: una única geometría vectorial sobre el
  // raster CIREN. No escucha moveend ni vive en estado Leaflet de React; al
  // cambiar la selección se elimina por completo y se crea una sola capa.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (propiedadRuralHighlightRef.current) {
      map.removeLayer(propiedadRuralHighlightRef.current);
      propiedadRuralHighlightRef.current = null;
    }
    if (!showPropiedadesRurales || !selectedRuralFeature) return;

    const { feature, extent } = selectedRuralFeature;
    const layer = L.geoJSON(feature, {
      style: {
        color: PROPIEDADES_RURALES_COLOR,
        weight: 3,
        opacity: 1,
        fillColor: PROPIEDADES_RURALES_COLOR,
        fillOpacity: 0.12,
      },
      onEachFeature(item, featureLayer) {
        const props = item.properties;
        featureLayer.bindPopup(
          `<div style="font-size:.8rem;line-height:1.45;min-width:230px">` +
          `<div style="font-weight:600;font-size:.92rem;color:${PROPIEDADES_RURALES_COLOR}">ROL ${esc(props.rol)}</div>` +
          `<div style="opacity:.7">${esc(props.comuna ?? 'Comuna no informada')} · ${esc(props.sourceRegion)}</div>` +
          `<div style="margin-top:.35rem;font-size:.65rem;opacity:.55">CIREN ${esc(props.vintage)} · ${esc(props.disclaimer)}</div>` +
          `</div>`,
          { maxWidth: 320 },
        );
      },
    }).addTo(map);
    propiedadRuralHighlightRef.current = layer;
    reorderOverlays();
    const [west, south, east, north] = extent;
    map.flyToBounds(L.latLngBounds([south, west], [north, east]), {
      padding: [45, 45],
      maxZoom: 17,
      duration: 1.2,
    });
    layer.openPopup();

    return () => {
      if (map.hasLayer(layer)) map.removeLayer(layer);
      if (propiedadRuralHighlightRef.current === layer) propiedadRuralHighlightRef.current = null;
    };
  }, [showPropiedadesRurales, selectedRuralFeature, reorderOverlays]);

  // Capas KML del usuario — ya parseadas a GeoJSON en el navegador (lib/kml).
  // Se sincronizan por id: se quitan las eliminadas u ocultas, se reconstruyen
  // las que cambiaron de color o de alias, se agregan las visibles que falten,
  // y al aparecer una capa recién subida el mapa vuela a su extensión para
  // confirmar visualmente la carga (no las restauradas del navegador: ahí
  // manda el encuadre del enlace).
  const { simboloKml } = preferencias;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const styleKey = (k: KmlLayer): string =>
      `${simboloKml}|${k.colorMode}|${k.color}|${k.colorSeed}|${kmlDisplayName(k)}`;
    const wanted = new Map(kmlLayers.filter((k) => k.visible).map((k) => [k.id, k]));

    for (const [id, layer] of kmlRef.current) {
      const next = wanted.get(id);
      if (!next || kmlStyleKeys.current.get(id) !== styleKey(next)) {
        map.removeLayer(layer);
        kmlRef.current.delete(id);
        kmlStyleKeys.current.delete(id);
      }
    }

    let added: L.GeoJSON | null = null;
    for (const [id, kml] of wanted) {
      if (kmlRef.current.has(id)) continue;
      // Leaflet entrega a style/onEachFeature el MISMO objeto Feature del
      // arreglo, así que el índice sale de un Map por referencia.
      const indexOf = new Map(kml.geojson.features.map((f, i) => [f as object, i]));
      const styleOf = (feature: { properties?: unknown } | undefined) =>
        kmlFeatureStyle(
          kml,
          feature?.properties as KmlFeatureProps | undefined,
          feature ? (indexOf.get(feature) ?? 0) : 0,
        );
      const layer = L.geoJSON(kml.geojson, {
        style: (feature) => styleOf(feature),
        pointToLayer(feature, latlng) {
          const s = styleOf(feature);
          if (simboloKml === 'pin') {
            return new PinCanvas(latlng, { fillColor: s.fillColor });
          }
          return L.circleMarker(latlng, {
            radius: 6,
            color: s.color,
            fillColor: s.fillColor,
            fillOpacity: 0.75,
            weight: 1.5,
          });
        },
        onEachFeature(feature, featureLayer) {
          const s = styleOf(feature);
          featureLayer.bindPopup(buildKmlPopup(feature.properties, kml, s.color), {
            maxWidth: 280,
          });
        },
      }).addTo(map);
      kmlRef.current.set(id, layer);
      kmlStyleKeys.current.set(id, styleKey(kml));
      if (!seenKmlIds.current.has(id)) {
        seenKmlIds.current.add(id);
        if (!kml.restaurada) added = layer;
      }
    }

    if (added) {
      const bounds = added.getBounds();
      // z18 y no z15: un par de lotes urbanos a z15 mide pocos píxeles y sus
      // etiquetas se pisarían.
      if (bounds.isValid()) map.flyToBounds(bounds, { padding: [40, 40], maxZoom: 18 });
    }
    reorderOverlays();
  }, [kmlLayers, simboloKml, reorderOverlays]);

  useKmlEtiquetas({
    mapRef,
    kmlRef,
    visiblesRef: kmlEtiquetasRef,
    kmlLayers,
    texto: preferencias.etiquetaTexto,
    tamano: preferencias.etiquetaTamano,
    todas: preferencias.etiquetaTodas,
    simbolo: simboloKml,
  });

  // Resultado del geocoder: vuela a la zona (bbox si existe, si no zoom 15) y
  // deja un marcador pulsante con el nombre del lugar. El marcador anterior se
  // quita al elegir otro resultado (cleanup del efecto).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) return;

    const icon = L.divIcon({
      className: 'geo-focus',
      html: '<span class="geo-focus-ring"></span><span class="geo-focus-dot"></span>',
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });
    const marker = L.marker([focus.lat, focus.lng], { icon, zIndexOffset: 1000 });
    marker.bindPopup(
      `<div style="font-size:0.8rem;line-height:1.4;max-width:240px">${esc(focus.label)}</div>`,
    );
    marker.addTo(map);

    if (focus.bbox) {
      const [south, north, west, east] = focus.bbox;
      map.flyToBounds(L.latLngBounds([south, west], [north, east]), {
        maxZoom: 16,
        padding: [40, 40],
        duration: 1.4,
      });
    } else {
      map.flyTo([focus.lat, focus.lng], 15, { duration: 1.4 });
    }

    return () => {
      map.removeLayer(marker);
    };
  }, [focus]);

  // Comuna elegida en el filtro: vuela a la extensión de sus transacciones,
  // una sola vez por elección (cambiar luego los años no vuelve a encuadrar).
  const encuadreHecho = useRef<number | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !encuadre || encuadreHecho.current === encuadre.key) return;
    encuadreHecho.current = encuadre.key;
    const [south, west, north, east] = encuadre.extension;
    map.flyToBounds(L.latLngBounds([south, west], [north, east]), {
      padding: [40, 40],
      maxZoom: 15,
      duration: 1.2,
    });
  }, [encuadre]);

  // `data-basemap` selecciona el filtro CSS del lienzo (globals.css): `none`
  // para los fondos que se muestran tal cual, `light`/`dark` para el lienzo
  // neutro. Va en el contenedor, no en :root, para que el filtro se limite al
  // panel de tiles del mapa y nunca toque los overlays vectoriales.
  // `data-basemap-blank` reemplaza el gris de fábrica de Leaflet cuando no hay
  // capa de tiles («Sin fondo»).
  return (
    <>
      <div
        ref={containerRef}
        data-basemap={basemapFilterKey(basemap, isDark)}
        data-basemap-blank={getBasemap(basemap).url === null ? 'true' : undefined}
        className="h-full w-full"
      />
      {teselas.aviso && (
        <div
          role="status"
          className="pointer-events-none absolute bottom-8 left-1/2 z-(--z-map-overlay) w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-full border border-border bg-[var(--background)]/95 px-3 py-1.5 text-center text-xs leading-snug text-muted-foreground shadow-lg backdrop-blur"
        >
          {teselas.aviso}
        </div>
      )}
      {paisajes.popup && createPortal(
        <PaisajePopup
          paisaje={paisajes.popup.paisaje}
          onListo={paisajes.popup.ajustar}
          onReproducir={() => paisajes.popup && paisajes.reproducir(paisajes.popup.paisaje)}
        />,
        paisajes.popup.nodo,
      )}
      {paisajes.activo && (
        <PaisajeReproductor
          key={paisajes.activo.id}
          paisaje={paisajes.activo}
          mapRef={mapRef}
          overlayRef={paisajeRef}
          cuadroRef={paisajeCuadroRef}
          reorderOverlays={reorderOverlays}
          onCerrar={paisajes.cerrar}
        />
      )}
    </>
  );
}
