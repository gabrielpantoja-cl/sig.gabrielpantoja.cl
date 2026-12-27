'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import type { GeocodeResult } from '@/lib/types';
import { SUELOS_SERVICE_NAME, type SuelosStatus } from '@/lib/suelos';
import { HUMEDALES_SERVICE_NAME, type HumedalesStatus } from '@/lib/humedales';
import type { RelieveModo } from '@/lib/relieve';
import type { RemoteRasterStatus } from '@/lib/remote-raster';
import { NDVI_VISUAL_SERVICE_NAME, type NdviVisualEstado } from '@/lib/ndvi-visual';
import {
  PROPIEDADES_RURALES_SERVICE_NAME,
  type PropiedadesRuralesStatus,
} from '@/lib/propiedades-rurales';
import { SII_PREDIOS_SERVICE_NAME, type SiiPrediosStatus } from '@/lib/sii-predios';
import { type HexbinStatus, type HexbinUnidad } from '@/lib/hexbins';
import type { ConservadoresStatus } from '@/lib/conservadores';
import { RetroLoader } from '@/components/RetroLoader';
import { MapLayerStatus, type MapLayerNotice } from '@/components/MapLayerStatus';
import { statusMessage, statusNeedsMapNotice, type AnyRemoteStatus } from '@/lib/layer-status';
import { IPT_SERVICE_NAME } from '@/lib/ipt';
import { LayersControl } from '@/components/LayersControl';
import { DEFAULT_LAYER_OPACITY } from '@/lib/layer-opacity';
import { MapPanel, type PanelId } from '@/components/MapPanel';
import { BasemapSwitcher } from '@/components/BasemapSwitcher';
import { PreferenciasMapa } from '@/components/PreferenciasMapa';
import {
  getPreferenciasServerSnapshot,
  getPreferenciasSnapshot,
  subscribePreferencias,
} from '@/lib/preferencias-store';
import {
  getBasemapServerSnapshot,
  getBasemapSnapshot,
  setBasemapPreference,
  subscribeBasemap,
} from '@/lib/basemap-store';
import { urlStatsDestinos } from '@/lib/stats-destino';
import { SearchFields, FilterFields, StatsFields } from '@/components/FieldGroups';
import { GeocoderSearch } from '@/components/GeocoderSearch';
import { InfoPanel } from '@/components/InfoPanel';
import { FichaPredioPanel } from '@/components/FichaPredioPanel';
import { VerticesUtmForm } from '@/components/VerticesUtmForm';
import {
  poligonoDeFeatures,
  poligonoDesdeVertices,
  type FichaPredio,
  type PoligonoGeoJson,
} from '@/lib/analisis-predio';
import { kmlDisplayName } from '@/lib/kml';
import type { Punto } from '@/lib/medicion';
import { track } from '@/lib/analytics';
import { buildExportMetadata } from '@/lib/export-metadata';
import { canvasAJpeg, type MapaAnexo } from '@/lib/ficha-anexo-pdf';
import type { ExtensionExport, LayerMetadataEntry, MapExportHandle } from '@/lib/map-export';
import { serializeDestinos } from '@/lib/destinos';
import { extensionRobusta } from '@/lib/encuadre';
import { withDataset } from '@/lib/dataset';
import { useCbrData } from '@/hooks/useCbrData';
import { useFullExport } from '@/hooks/useFullExport';
import { DESCARGAS_PAUSADAS } from '@/lib/descargas';
import { useCloseOnBack } from '@/hooks/useCloseOnBack';
import { useKmlLayers } from '@/hooks/useKmlLayers';
import { useFileDrop } from '@/hooks/useFileDrop';
import { KmlDropOverlay } from '@/components/KmlDropOverlay';
import { useRuralRolSearch } from '@/hooks/useRuralRolSearch';
import { PERMALINK_DEFAULTS, usePermalinkSync } from '@/hooks/usePermalink';
import { montoParams, parsePermalink, type MontoUnidad, type PermalinkLayer, type PermalinkState } from '@/lib/permalink';
import type { RangoAnios } from '@/lib/anios';
import { leerRam } from '@/lib/cbr-cache';
import { vistaRecordada } from '@/lib/vista-sesion';
import { fetchTilesManifest, recordarTeselas, teselasPedidas } from '@/lib/transacciones-manifest';
import { baseAtrasada, totalCargador, type ManifiestoCargador } from '@/lib/total-cargador';

// El RetroLoader de page.tsx cubre también la carga del módulo, así que el
// dynamic no necesita fallback propio (evita dos loaders superpuestos).
const MapView = dynamic(() => import('@/components/MapView'), {
  ssr: false,
  loading: () => null,
});

const fmtCLP = (v: number | null | undefined): string =>
  v == null
    ? '—'
    : new Intl.NumberFormat('es-CL', {
        style: 'currency',
        currency: 'CLP',
        maximumFractionDigits: 0,
      }).format(v);

const fmtInt = (v: number): string => v.toLocaleString('es-CL');

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

const SearchIcon = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <line x1="21" y1="21" x2="16.5" y2="16.5" />
  </svg>
);

const FilterIcon = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <line x1="4" y1="6" x2="20" y2="6" />
    <line x1="7" y1="12" x2="17" y2="12" />
    <line x1="10" y1="18" x2="14" y2="18" />
  </svg>
);

const StatsIcon = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <line x1="5" y1="20" x2="5" y2="12" />
    <line x1="12" y1="20" x2="12" y2="4" />
    <line x1="19" y1="20" x2="19" y2="9" />
  </svg>
);

const ShareIcon = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5" />
    <path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5" />
  </svg>
);

/** Handle imperativo hacia MapView para disparar el export a PNG. La función
 *  es provista por el componente (tiene acceso al mapa y a los refs de las
 *  capas) y la página sólo la invoca y la bloquea mientras está corriendo.
 *  Acepta `{ metadata }` opcional: page.tsx construye el cajetín de
 *  trazabilidad legal en el momento del click (con los filtros vigentes) y
 *  se lo pasa para que MapView lo reenvíe a `exportMapToPng`. */
/** Leyenda de lo que la ficha dibuja, para el mapa del anexo PDF (mismos
 *  colores que `useFichaPredioLayer`). */
const CAJETIN_ANEXO: LayerMetadataEntry[] = [
  { title: 'Predio analizado', details: '', color: 'hsl(153, 40%, 32%)', shape: 'square' },
  { title: 'Transacciones del anexo', details: 'Las más cercanas al predio', color: '#7c3aed', shape: 'dot' },
];

// La query con que se abrió la pestaña, leída una sola vez: las escrituras
// posteriores del permalink (replaceState) no deben volver a montar la app.
let openingSearch: string | null = null;
const subscribeNever = () => () => {};
// Sin query en la URL (se volvió con «Volver al mapa»), se repone la última
// vista de la pestaña (`lib/vista-sesion.ts`). Un permalink siempre gana.
// `?teselas=` se guarda aquí, antes de que el permalink reescriba la URL.
const getOpeningSearch = () => {
  if (openingSearch === null) recordarTeselas(window.location.search);
  return (openingSearch ??= window.location.search || vistaRecordada());
};
const getServerSearch = () => '';

/**
 * `openingSearch` se fija una vez por montaje de la página. Al salir del mapa
 * se suelta, para que volver lea la vista recordada y no la query con que se
 * abrió la pestaña. El contador evita soltarla en el desmontaje simulado de
 * StrictMode (desmontaje y montaje van en el mismo tick).
 */
let montajes = 0;
function useSoltarBusquedaAlSalir() {
  useEffect(() => {
    montajes++;
    return () => {
      montajes--;
      queueMicrotask(() => {
        if (montajes === 0) openingSearch = null;
      });
    };
  }, []);
}

/**
 * El servidor no conoce la query (la página es estática), así que pinta la
 * vista por defecto. Si la pestaña se abrió con un permalink, al hidratar la
 * query cambia, cambia la `key` y `SigApp` se monta de nuevo con ese estado
 * en sus `useState` iniciales — sin desajuste de hidratación y sin cascadas de
 * `setState` en efectos. Sin query (el caso común) la key no cambia y no hay
 * segundo montaje.
 */
export default function Home() {
  const search = useSyncExternalStore(subscribeNever, getOpeningSearch, getServerSearch);
  useSoltarBusquedaAlSalir();
  const initial = useMemo(() => parsePermalink(search, PERMALINK_DEFAULTS), [search]);
  return <SigApp key={search} initial={initial} />;
}

function SigApp({ initial }: { initial: PermalinkState }) {
  const on = (layer: PermalinkLayer) => initial.layers.includes(layer);
  const [comuna, setComuna] = useState(initial.filters.comuna);
  // Comuna elegida A MANO en el filtro, con un contador para que elegir dos
  // veces la misma vuelva a encuadrar. Una comuna que llega desde un
  // permalink no cuenta: ese enlace ya trae su propio encuadre.
  const [comunaElegida, setComunaElegida] = useState<{ key: number; comuna: string } | null>(null);
  const handleComunaChange = useCallback((value: string) => {
    setComuna(value);
    setComunaElegida((prev) => (value === 'todas' ? null : { key: (prev?.key ?? 0) + 1, comuna: value }));
  }, []);
  const [anioFrom, setAnioFrom] = useState<number | null>(initial.filters.anioMin);
  const [anioTo, setAnioTo] = useState<number | null>(initial.filters.anioMax);
  const rangoAnios = useMemo<RangoAnios>(() => ({ desde: anioFrom, hasta: anioTo }), [anioFrom, anioTo]);
  const setRangoAnios = useCallback((r: RangoAnios) => {
    setAnioFrom(r.desde);
    setAnioTo(r.hasta);
  }, []);
  const [fechaDesde, setFechaDesde] = useState(initial.filters.fechaDesde);
  const [fechaHasta, setFechaHasta] = useState(initial.filters.fechaHasta);
  const [montoMin, setMontoMin] = useState(initial.filters.montoMin);
  const [montoMax, setMontoMax] = useState(initial.filters.montoMax);
  const [montoUnidad, setMontoUnidad] = useState<MontoUnidad>(initial.filters.montoUnidad);
  const [supMin, setSupMin] = useState(initial.filters.supMin);
  const [supMax, setSupMax] = useState(initial.filters.supMax);
  const [destinos, setDestinos] = useState<string[]>(initial.filters.destinos);
  const [predio, setPredio] = useState(initial.filters.predio);
  const [rol, setRol] = useState(initial.filters.rol);

  // Resultado del geocoder: MapView vuela ahí y deja un marcador pulsante.
  const [focus, setFocus] = useState<GeocodeResult | null>(null);
  const handleGeocode = useCallback((result: GeocodeResult) => {
    track('geocode');
    setFocus(result);
  }, []);


  const queryString = useMemo(() => {
    const p = new URLSearchParams();
    if (comuna !== 'todas') p.set('comuna', comuna);
    if (anioFrom != null) p.set('anio_min', String(anioFrom));
    if (anioTo != null) p.set('anio_max', String(anioTo));
    if (fechaDesde) p.set('fecha_desde', fechaDesde);
    if (fechaHasta) p.set('fecha_hasta', fechaHasta);
    const [montoMinKey, montoMaxKey] = montoParams(montoUnidad);
    if (montoMin) p.set(montoMinKey, montoMin);
    if (montoMax) p.set(montoMaxKey, montoMax);
    if (supMin) p.set('sup_min', supMin);
    if (supMax) p.set('sup_max', supMax);
    if (destinos.length > 0) p.set('destinos', serializeDestinos(destinos));
    if (predio.trim()) p.set('predio', predio.trim());
    if (rol.trim()) p.set('rol', rol.trim());
    return p.toString();
  }, [comuna, anioFrom, anioTo, fechaDesde, fechaHasta, montoMin, montoMax, montoUnidad, supMin, supMax, destinos, predio, rol]);

  const activeFilters = [
    comuna !== 'todas',
    anioFrom != null || anioTo != null,
    fechaDesde,
    fechaHasta,
    montoMin,
    montoMax,
    supMin,
    supMax,
    destinos.length > 0,
  ].filter(Boolean).length;

  const clearFilters = useCallback(() => {
    setComuna('todas');
    setAnioFrom(null);
    setAnioTo(null);
    setFechaDesde('');
    setFechaHasta('');
    setMontoMin('');
    setMontoMax('');
    setSupMin('');
    setSupMax('');
    setDestinos([]);
    track('filter_clear');
  }, []);

  const activeSearch = [predio.trim(), rol.trim()].filter(Boolean).length;

  // Arranque con progreso real, en dos fases: descarga del dataset (5–60%) y
  // render de los marcadores en el mapa (64–99%). `bootDone` recién se activa
  // cuando MapView confirma que los clusters están pintados, de modo que el
  // 100% de la barra coincide con el mapa visible (sin pantallazo en blanco).
  //
  // Si el conjunto de estos filtros ya está en la RAM (se volvió al mapa desde
  // `/terminos` o `/privacidad`), no hay arranque: ni loader ni página inerte.
  const [enCaliente] = useState(() => leerRam(queryString) != null);
  const [bootProgress, setBootProgress] = useState(enCaliente ? 100 : 3);
  const [bootDone, setBootDone] = useState(enCaliente);
  const booting = useRef(!enCaliente);
  // «Saltar y explorar mientras carga»: el loader se va, la carga sigue y una
  // píldora avisa el avance y el final. Mientras el loader está a la vista la
  // página queda `inert`: nada parece usable antes de tiempo.
  const [loaderSkipped, setLoaderSkipped] = useState(false);
  const [loaderGone, setLoaderGone] = useState(enCaliente);
  const [loadedNotice, setLoadedNotice] = useState(false);
  const loaderSkippedRef = useRef(false);
  const loadedNoticeTimer = useRef(0);
  // Si las transacciones están apagadas (permalink sin `puntos`) o el filtro
  // devuelve 0, el clúster nunca informa que terminó de pintar: el arranque
  // se da por cumplido al decodificar. Antes el loader quedaba trabado.
  const showPointsRef = useRef(initial.layers.includes('puntos'));

  const handleRenderProgress = useCallback((processed: number, total: number) => {
    if (!booting.current || total === 0) return;
    setBootProgress(64 + Math.round((processed / total) * 35));
  }, []);

  const finishBoot = useCallback((medir: boolean) => {
    if (!booting.current) return;
    booting.current = false;
    setBootProgress(100);
    setBootDone(true);
    // Tiempo real hasta el mapa usable: la métrica a optimizar (21 MB de puntos).
    // Un arranque desde la caché del navegador no se mide: no es la descarga.
    if (medir) track('boot', { ms: Math.round(performance.now()) });
    if (loaderSkippedRef.current) {
      setLoadedNotice(true);
      window.clearTimeout(loadedNoticeTimer.current);
      loadedNoticeTimer.current = window.setTimeout(() => setLoadedNotice(false), 5000);
    }
  }, []);
  const handleRenderComplete = useCallback(() => finishBoot(true), [finishBoot]);
  useEffect(() => () => window.clearTimeout(loadedNoticeTimer.current), []);

  const bootProgressRef = useRef(3);
  useEffect(() => {
    bootProgressRef.current = bootProgress;
  }, [bootProgress]);
  const handleSkipLoader = useCallback(() => {
    loaderSkippedRef.current = true;
    setLoaderSkipped(true);
    track('boot_skip', { pct: bootProgressRef.current });
  }, []);
  const handleLoaderGone = useCallback(() => setLoaderGone(true), []);

  // Capa de teselas (modo por defecto desde G4): el mapa dibuja el `.pmtiles`,
  // así que la pantalla de carga cuenta el total de `tiles.json` (ver
  // `totalCargador`) y no se descarga el conjunto de puntos (`sinPuntos`).
  const [manifiestoTeselas, setManifiestoTeselas] = useState<ManifiestoCargador>(() =>
    teselasPedidas() ? 'pendiente' : 'off',
  );
  useEffect(() => {
    if (manifiestoTeselas !== 'pendiente') return;
    const ctrl = new AbortController();
    fetchTilesManifest(ctrl.signal).then((m) => {
      if (!ctrl.signal.aborted) setManifiestoTeselas(m ?? 'fallo');
    });
    return () => ctrl.abort();
  }, [manifiestoTeselas]);

  const debouncedQs = useDebounced(queryString, 400);
  // Con la capa de teselas (modo por defecto) el mapa no necesita el conjunto
  // de puntos. Solo se piden los de una comuna elegida, para encuadrarla
  // (`encuadre`, más abajo). Si `tiles.json` falla tampoco se pide el conjunto
  // completo: saturaría la base de la que salen filtros y estadísticas.
  const sinPuntos = manifiestoTeselas !== 'off' && !new URLSearchParams(debouncedQs).get('comuna');

  const {
    facets,
    points,
    stats,
    loading,
    error,
    datasetToken,
    datasetCount,
    datosNuevos,
    recargarDatos,
  } = useCbrData(debouncedQs, {
    onDownloadProgress: (frac) => {
      if (booting.current) setBootProgress(5 + Math.round(frac * 55));
    },
    onDecoded: (count, desdeCache) => {
      if (!booting.current) return;
      // Copia de IndexedDB (tras un F5): el mapa se muestra ya; los marcadores
      // se pintan con el mapa a la vista, sin esperar la barra.
      if (desdeCache) {
        finishBoot(false);
        return;
      }
      setBootProgress(64); // dataset decodificado; falta el render
      // Sin marcadores que pintar no habrá aviso del clúster: se cierra aquí,
      // después de que el estado nuevo alcance a renderizar.
      if (count === 0 || !showPointsRef.current) window.setTimeout(handleRenderComplete, 0);
    },
    onError: () => {
      // Cierra el loader para que el mensaje de error quede visible.
      if (booting.current) track('boot_error');
      booting.current = false;
      setBootDone(true);
    },
  }, { sinPuntos });

  // El mapa de calor agrega la MISMA tabla en Neon por viewport y se cachea
  // igual en el borde: sin el token del conjunto quedaría mostrando medianas
  // de la carga anterior cuando los puntos ya son los nuevos.
  const hexbinFiltersQs = useMemo(
    () => withDataset(debouncedQs, datasetToken),
    [debouncedQs, datasetToken],
  );

  // Encuadre de la comuna elegida: se deriva cuando los puntos cargados ya son
  // los de esa comuna, así el vuelo usa la selección real y no la anterior.
  // TODOS, no el primero: durante el debounce `points` sigue siendo el
  // conjunto anterior (todo Chile), y si su primer punto era de esa comuna el
  // mapa volaba a la extensión del país.
  const encuadre = useMemo(() => {
    if (!comunaElegida || loading || points.length === 0) return null;
    if (!points.every((p) => p.comuna === comunaElegida.comuna)) return null;
    const extension = extensionRobusta(points);
    return extension ? { key: comunaElegida.key, extension } : null;
  }, [comunaElegida, loading, points]);

  // Mobile: consolidated drawer (search + filters + stats), closed by default
  // so the map owns the screen.
  const [drawerOpen, setDrawerOpen] = useState(false);
  useCloseOnBack(drawerOpen, () => setDrawerOpen(false));

  // Desktop: floating panels over the map, only one open at a time.
  const [activePanel, setActivePanel] = useState<PanelId | null>(null);
  // Toggling any panel closes the mobile drawer first: both live at
  // z-(--z-drawer-backdrop)/z-(--z-drawer) and would otherwise stack two open layers on screen.
  const togglePanel = (id: PanelId) => {
    setDrawerOpen(false);
    setActivePanel((p) => (p === id ? null : id));
  };

  // Capa CIREN de propiedades rurales: la enciende también la búsqueda por ROL.
  const [showPropiedadesRurales, setShowPropiedadesRurales] = useState(on('propiedades_rurales'));
  const [propiedadesRuralesStatus, setPropiedadesRuralesStatus] = useState<PropiedadesRuralesStatus>({ kind: 'idle' });

  // El ROL encontrado enciende la capa CIREN y libera la pantalla en móvil.
  const handleRuralFeatureSelected = useCallback(() => {
    setShowPropiedadesRurales(true);
    setDrawerOpen(false);
  }, []);
  const { ruralRolSearch, selectedRuralFeature, clearRuralSearch, selectRuralMatch, locateRuralRol } =
    useRuralRolSearch({ rol, comuna, onFeatureSelected: handleRuralFeatureSelected });

  const handleRolChange = useCallback((value: string) => {
    setRol(value);
    clearRuralSearch();
  }, [clearRuralSearch]);

  // Ficha del predio: el polígono que «Medir» entregó y la respuesta vigente
  // (sus comparables se dibujan en el mapa).
  const [predioAnalizado, setPredioAnalizado] = useState<{
    geometry: PoligonoGeoJson;
    origen: string;
    /** Vértices UTM pegados: el anexo advierte el datum. */
    desdeUtm: boolean;
  } | null>(null);
  const predioGeometry = predioAnalizado?.geometry ?? null;
  const [fichaPredio, setFichaPredio] = useState<FichaPredio | null>(null);
  const cerrarFicha = useCallback(() => {
    setPredioAnalizado(null);
    setFichaPredio(null);
  }, []);

  // Toda entrada de la ficha del predio pasa por aquí: polígono dibujado con
  // «Medir», vértices UTM pegados, una capa KML o el predio CIREN por ROL.
  const analizarPredio = useCallback((geometry: PoligonoGeoJson, origen: string, desdeUtm = false) => {
    setActivePanel(null);
    setDrawerOpen(false);
    setFichaPredio(null);
    setPredioAnalizado({ geometry, origen, desdeUtm });
  }, []);
  const handleAnalizarPredio = useCallback(
    (vertices: Punto[]) => analizarPredio(poligonoDesdeVertices(vertices), 'Polígono dibujado'),
    [analizarPredio],
  );
  const handleAnalizarUtm = useCallback(
    (vertices: Punto[]) => analizarPredio(poligonoDesdeVertices(vertices), `${vertices.length} vértices UTM`, true),
    [analizarPredio],
  );
  const handleAnalizarRural = useCallback(() => {
    if (!selectedRuralFeature) return;
    const rolCiren = selectedRuralFeature.feature.properties?.rol;
    const geometry = poligonoDeFeatures({ features: [selectedRuralFeature.feature] });
    if (!geometry) return;
    analizarPredio(
      geometry,
      `Predio CIREN${typeof rolCiren === 'string' && rolCiren ? ` · ROL ${rolCiren}` : ''}`,
    );
  }, [analizarPredio, selectedRuralFeature]);

  // Las transacciones CBR son la capa principal y vienen activadas por defecto,
  // pero el perito las puede ocultar para componer una vista limpia (por ej.
  // al exportar el mapa como anexo PNG de un informe de tasación).
  const [showPoints, setShowPoints] = useState(on('puntos'));
  useEffect(() => {
    showPointsRef.current = showPoints;
  }, [showPoints]);
  const [showConservadores, setShowConservadores] = useState(on('conservadores'));
  const [conservadoresStatus, setConservadoresStatus] = useState<ConservadoresStatus>({ kind: 'idle' });
  const [showPaisajes, setShowPaisajes] = useState(on('paisajes'));
  const [showProtected, setShowProtected] = useState(on('areas_protegidas'));
  const [showUrbanLimit, setShowUrbanLimit] = useState(on('limite_urbano'));
  const [showComunas, setShowComunas] = useState(on('comunas'));
  const [showRedVial, setShowRedVial] = useState(on('red_vial'));
  const [showRedDrenaje, setShowRedDrenaje] = useState(on('red_drenaje'));
  const [showLineasTransmision, setShowLineasTransmision] = useState(on('lineas_transmision'));
  const [showRedFerroviaria, setShowRedFerroviaria] = useState(on('red_ferroviaria'));
  const [showSuelos, setShowSuelos] = useState(on('suelos'));
  const [suelosStatus, setSuelosStatus] = useState<SuelosStatus>({ kind: 'idle' });
  const [showBioclima, setShowBioclima] = useState(on('bioclima'));
  const [bioclimaVariable, setBioclimaVariable] = useState<'temperature' | 'precipitation'>(initial.bioclima);
  const [layerOpacity, setLayerOpacity] = useState(DEFAULT_LAYER_OPACITY);
  const [showCatastroFruticola, setShowCatastroFruticola] = useState(on('catastro_fruticola'));
  const [showVegetacional, setShowVegetacional] = useState(on('vegetacional'));
  const [vegetacionalStatus, setVegetacionalStatus] = useState<RemoteRasterStatus>({ kind: 'idle' });
  const [showHumedales, setShowHumedales] = useState(on('humedales'));
  const [humedalesStatus, setHumedalesStatus] = useState<HumedalesStatus>({ kind: 'idle' });
  const [showZonificacionPrc, setShowZonificacionPrc] = useState(on('zonificacion_prc'));
  const [zonificacionPrcStatus, setZonificacionPrcStatus] = useState<RemoteRasterStatus>({ kind: 'idle' });
  const [showZonificacionPri, setShowZonificacionPri] = useState(on('zonificacion_pri'));
  const [zonificacionPriStatus, setZonificacionPriStatus] = useState<RemoteRasterStatus>({ kind: 'idle' });
  const [showNdviVisual, setShowNdviVisual] = useState(on('ndvi_visual'));
  const [ndviVisualStatus, setNdviVisualStatus] = useState<NdviVisualEstado>({ kind: 'idle' });
  const [showRelieve, setShowRelieve] = useState(on('relieve'));
  const [relieveModo, setRelieveModo] = useState<RelieveModo>(initial.relieve);
  const [relieveStatus, setRelieveStatus] = useState<RemoteRasterStatus>({ kind: 'idle' });
  const [showSiiPredios, setShowSiiPredios] = useState(on('sii_predios'));
  const [siiPrediosStatus, setSiiPrediosStatus] = useState<SiiPrediosStatus>({ kind: 'idle' });
  // Mapa de calor de valor. El destino arranca en habitacional: es el 57 % de
  // la base y el caso urbano que el usuario quiere ver primero.
  const [showHexbins, setShowHexbins] = useState(on('mapa_calor'));
  const [hexbinDestino, setHexbinDestino] = useState(initial.destino);
  const [hexbinMinN, setHexbinMinN] = useState(initial.minN);
  const [hexbinUnidad, setHexbinUnidad] = useState<HexbinUnidad>(initial.unidad);
  const [hexbinStatus, setHexbinStatus] = useState<HexbinStatus>({ kind: 'idle' });

  // «Reintentar» de un aviso sobre el mapa: cada incremento hace que las capas
  // remotas cuya última petición falló vuelvan a pedir (RASTER_RETRY_EVENT).
  const [rasterRetryNonce, setRasterRetryNonce] = useState(0);
  // Una línea por capa remota encendida que carga, necesita zoom, está en
  // pausa o falló. Los textos son los mismos de su fila en el catálogo.
  const mapLayerNotices: MapLayerNotice[] = (
    [
      ['zonificacionPrc', 'Zonificación PRC', showZonificacionPrc, zonificacionPrcStatus, 'MINVU', IPT_SERVICE_NAME],
      ['zonificacionPri', 'Planes intercomunales', showZonificacionPri, zonificacionPriStatus, 'MINVU', IPT_SERVICE_NAME],
      ['propiedadesRurales', 'Propiedades rurales', showPropiedadesRurales, propiedadesRuralesStatus, 'CIREN', PROPIEDADES_RURALES_SERVICE_NAME],
      ['siiPredios', 'Deslindes SII', showSiiPredios, siiPrediosStatus, 'SII', SII_PREDIOS_SERVICE_NAME],
      ['suelos', 'Suelos', showSuelos, suelosStatus, 'CIREN', SUELOS_SERVICE_NAME],
      ['vegetacional', 'Recursos vegetacionales', showVegetacional, vegetacionalStatus, 'CONAF', 'CONAF'],
      ['humedales', 'Humedales', showHumedales, humedalesStatus, 'MMA', HUMEDALES_SERVICE_NAME],
      ['ndviVisual', 'NDVI', showNdviVisual, ndviVisualStatus, 'Sentinel-2', NDVI_VISUAL_SERVICE_NAME],
      ['relieve', 'Relieve', showRelieve, relieveStatus, 'Copernicus', 'Copernicus DEM (AWS)'],
    ] satisfies [string, string, boolean, AnyRemoteStatus, string, string][]
  ).flatMap(([id, label, on, status, provider, service]) => {
    if (!on || !statusNeedsMapNotice(status)) return [];
    const message = statusMessage(status, provider, service);
    return message ? [{ id, label, message, kind: status.kind }] : [];
  });

  // Mapa base. La preferencia vive en localStorage y se lee por
  // `useSyncExternalStore` (ver lib/basemap-store.ts): el servidor pinta el
  // fondo por defecto, el cliente el guardado, sin hidratación rota ni
  // parpadeo del mapa al montar.
  const storedBasemap = useSyncExternalStore(
    subscribeBasemap,
    getBasemapSnapshot,
    getBasemapServerSnapshot,
  );
  // Un permalink con `fondo=` manda sobre la preferencia guardada, pero sin
  // pisarla: abrir un enlace ajeno no cambia el fondo por defecto del usuario.
  // En cuanto elige otro fondo, vuelve a mandar su preferencia.
  const [linkBasemap, setLinkBasemap] = useState(initial.basemap);
  const basemap = linkBasemap ?? storedBasemap;
  // Preferencias de visualización: del dispositivo, fuera del permalink.
  const preferencias = useSyncExternalStore(
    subscribePreferencias,
    getPreferenciasSnapshot,
    getPreferenciasServerSnapshot,
  );
  const handleBasemap = useCallback((id: Parameters<typeof setBasemapPreference>[0]) => {
    track('basemap', { basemap: id });
    setLinkBasemap(null);
    setBasemapPreference(id);
  }, []);

  // Analítica: qué capas se encienden. Se compara contra el render anterior
  // en vez de envolver cada uno de los quince `onToggle*`, así una capa nueva
  // queda medida con solo sumarla a este objeto. El estado inicial no cuenta
  // (los puntos CBR vienen encendidos por defecto).
  const layerFlags = useMemo(() => ({
    puntos: showPoints,
    conservadores: showConservadores,
    mapa_calor: showHexbins,
    areas_protegidas: showProtected,
    limite_urbano: showUrbanLimit,
    comunas: showComunas,
    red_vial: showRedVial,
    red_drenaje: showRedDrenaje,
    lineas_transmision: showLineasTransmision,
    red_ferroviaria: showRedFerroviaria,
    suelos: showSuelos,
    bioclima: showBioclima,
    catastro_fruticola: showCatastroFruticola,
    vegetacional: showVegetacional,
    humedales: showHumedales,
    zonificacion_prc: showZonificacionPrc,
    zonificacion_pri: showZonificacionPri,
    propiedades_rurales: showPropiedadesRurales,
    sii_predios: showSiiPredios,
    ndvi_visual: showNdviVisual,
    relieve: showRelieve,
    paisajes: showPaisajes,
  }) satisfies Record<PermalinkLayer, boolean>, [
    showPoints, showConservadores, showHexbins, showProtected, showUrbanLimit, showComunas,
    showRedVial, showRedDrenaje, showLineasTransmision, showRedFerroviaria, showSuelos, showBioclima,
    showCatastroFruticola, showVegetacional, showHumedales, showPropiedadesRurales, showSiiPredios, showNdviVisual, showRelieve,
    showZonificacionPrc, showZonificacionPri, showPaisajes,
  ]);
  // Permalink: todo lo que define la vista, menos el encuadre (que llega de
  // MapView en cada `moveend`). `satisfies` arriba obliga a que cada capa
  // nueva también entre al enlace.
  const permalinkState = useMemo(() => ({
    layers: (Object.keys(layerFlags) as PermalinkLayer[]).filter((layer) => layerFlags[layer]),
    basemap,
    bioclima: bioclimaVariable,
    relieve: relieveModo,
    destino: hexbinDestino,
    minN: hexbinMinN,
    unidad: hexbinUnidad,
    filters: { comuna, anioMin: anioFrom, anioMax: anioTo, fechaDesde, fechaHasta, montoMin, montoMax, montoUnidad, supMin, supMax, destinos, predio, rol },
  }), [
    layerFlags, basemap, bioclimaVariable, relieveModo, hexbinDestino, hexbinMinN, hexbinUnidad,
    comuna, anioFrom, anioTo, fechaDesde, fechaHasta, montoMin, montoMax, montoUnidad, supMin, supMax, destinos, predio, rol,
  ]);
  const { onViewChange, flush: flushPermalink } = usePermalinkSync(permalinkState, initial.view);

  // «Compartir vista»: en celulares abre la hoja de compartir del sistema; en
  // escritorio copia el enlace. Antes se fuerza la escritura pendiente de la
  // URL para no compartir una vista atrasada.
  const [shareMessage, setShareMessage] = useState<string | null>(null);
  const shareTimer = useRef(0);
  const handleShare = useCallback(async () => {
    flushPermalink();
    const url = window.location.href;
    const say = (text: string) => {
      setShareMessage(text);
      window.clearTimeout(shareTimer.current);
      shareTimer.current = window.setTimeout(() => setShareMessage(null), 3500);
    };
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'SIG de suelo', url });
        track('share', { method: 'native' });
        return;
      }
      await navigator.clipboard.writeText(url);
      say('Enlace copiado. Incluye encuadre, capas, fondo y filtros.');
      track('share', { method: 'clipboard' });
    } catch (err) {
      // Cancelar la hoja de compartir no es un error que haya que mostrar.
      if (err instanceof DOMException && err.name === 'AbortError') return;
      say('No se pudo copiar: copia el enlace desde la barra de direcciones.');
    }
  }, [flushPermalink]);
  useEffect(() => () => window.clearTimeout(shareTimer.current), []);

  const prevLayerFlags = useRef(layerFlags);
  useEffect(() => {
    const prev = prevLayerFlags.current;
    prevLayerFlags.current = layerFlags;
    for (const [layer, on] of Object.entries(layerFlags)) {
      if (on && !prev[layer as keyof typeof prev]) track('layer_on', { layer });
    }
  }, [layerFlags]);

  // Imperative handle para el export PNG: MapView publica la función que
  // rasteriza la vista actual; aquí se la invoca y se bloquea el botón mientras
  // dura la generación del archivo (canvas.toBlob puede tardar >1s con 74k
  // pines re-proyectados). El cajetín de trazabilidad legal (filtros vigentes
  // + fuentes de capas activas) se construye acá, en el momento del click, y
  // se entrega por args para no inflar el deps array del useEffect en MapView.
  const {
    kmlLayers,
    kmlError,
    kmlImportando,
    kmlAviso,
    descartarKmlAviso,
    addKmlFiles,
    toggleKml,
    toggleKmlEtiquetas,
    removeKml,
    renameKml,
    setKmlColor,
    shuffleKmlColors,
    applyFileKmlColors,
  } = useKmlLayers();
  // Arrastrar KML/KMZ desde el equipo a cualquier parte de la página.
  const arrastrandoArchivos = useFileDrop((files) => {
    void addKmlFiles(files, 'arrastre');
  });
  const handleAnalizarKml = useCallback((id: string) => {
    const layer = kmlLayers.find((l) => l.id === id);
    const geometry = layer ? poligonoDeFeatures(layer.geojson) : null;
    if (layer && geometry) analizarPredio(geometry, `KML · ${kmlDisplayName(layer)}`);
  }, [analizarPredio, kmlLayers]);

  const mapExportRef = useRef<MapExportHandle | null>(null);
  const [exporting, setExporting] = useState(false);
  // Fallo del export. El PNG es el anexo del informe de tasación: si la
  // captura revienta, el usuario tiene que enterarse. Hasta la auditoría del
  // 2026-08-28 el botón volvía a su estado normal sin decir nada y la
  // excepción moría en la consola (ver docs/historico/auditoria-ux-2026-08.md).
  const [exportError, setExportError] = useState<string | null>(null);
  // Cajetín de trazabilidad con el estado vigente; lo usan el PNG y el mapa
  // del anexo PDF de la ficha.
  const construirCajetin = useCallback(
    () =>
      buildExportMetadata({
        showBioclima,
        bioclimaVariable,
        showPoints,
        showProtected,
        showUrbanLimit,
        showComunas,
        showRedVial,
        showRedDrenaje,
        showLineasTransmision,
        showRedFerroviaria,
        showSuelos,
        showCatastroFruticola,
        showVegetacional,
        showHumedales,
        showZonificacionPrc,
        showZonificacionPri,
        showPropiedadesRurales,
        showNdviVisual,
        showRelieve,
        relieveModo,
        showHexbins,
        hexbinStatus,
        comuna,
        anioFrom,
        anioTo,
        fechaDesde,
        fechaHasta,
        montoMin,
        montoMax,
        montoUnidad,
        supMin,
        supMax,
        destinos,
        predio,
        rol,
        stats,
        kmlLayers,
      }),
    [
      showBioclima, bioclimaVariable,
      showPoints, showProtected, showUrbanLimit, showComunas, showRedVial,
      showRedDrenaje, showLineasTransmision, showRedFerroviaria, showSuelos, showCatastroFruticola, showVegetacional, showHumedales, showPropiedadesRurales,
      showNdviVisual, showRelieve, relieveModo,
      showZonificacionPrc, showZonificacionPri,
      showHexbins, hexbinStatus,
      comuna, anioFrom, anioTo, fechaDesde, fechaHasta, montoMin, montoMax, montoUnidad, supMin, supMax, destinos, predio, rol,
      stats, kmlLayers,
    ],
  );

  const handleExportClick = useCallback(async () => {
    if (exporting || !mapExportRef.current) return;
    setExporting(true);
    setExportError(null);
    try {
      await mapExportRef.current({ metadata: construirCajetin() });
      track('export_png', { ok: true });
    } catch (err) {
      track('export_png', { ok: false });
      // El mensaje del error va al detalle porque identifica la pista que
      // falló (tiles, vectores, pines CBR) y ahorra abrir la consola.
      setExportError(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(false);
    }
  }, [exporting, construirCajetin]);

  // Mapa del anexo PDF: encuadra el predio y sus comparables y devuelve la
  // captura como JPEG. `null` = el anexo sale igual, sin mapa.
  const capturarMapaPredio = useCallback(
    async (extension: ExtensionExport): Promise<MapaAnexo | null> => {
      if (exporting || !mapExportRef.current) return null;
      setExporting(true);
      try {
        const canvas = await mapExportRef.current({
          metadata: [...CAJETIN_ANEXO, ...construirCajetin()],
          encuadre: extension,
        });
        return canvas ? canvasAJpeg(canvas) : null;
      } catch (err) {
        console.error('[anexo] captura del mapa:', err);
        return null;
      } finally {
        setExporting(false);
      }
    },
    [exporting, construirCajetin],
  );


  // Analítica: qué filtros se usan. Solo los NOMBRES de los campos, nunca sus
  // valores (un ROL o un monto no deben salir del navegador hacia la tabla).
  const lastFilterKeys = useRef('');
  useEffect(() => {
    const keys = Array.from(new URLSearchParams(debouncedQs).keys()).sort().join(',');
    if (keys === lastFilterKeys.current) return;
    lastFilterKeys.current = keys;
    if (keys) track('filter', { fields: keys });
  }, [debouncedQs]);
  // Sin filtros, la descarga es el archivo completo publicado junto al de
  // puntos: /api/export corta en 120.000 filas y el conjunto las supera.
  const fullExport = useFullExport(!DESCARGAS_PAUSADAS);
  // El token del conjunto va también en la descarga: así el CSV/GeoJSON
  // corresponde exactamente a lo que el usuario tiene en pantalla, aunque
  // alguna capa de caché decidiera guardar esta respuesta.
  const exportHref = (format: 'csv' | 'geojson') => {
    const completo = !debouncedQs ? fullExport?.[format] : null;
    if (completo) return completo;
    const qs = withDataset(debouncedQs, datasetToken);
    return `/api/export?${qs ? `${qs}&` : ''}format=${format}`;
  };
  const exportNote = debouncedQs
    ? null
    : fullExport
      ? `Conjunto completo: ${fullExport.count.toLocaleString('es-CL')} transacciones${
          fullExport.generatedAt ? ` al ${new Date(fullExport.generatedAt).toLocaleDateString('es-CL')}` : ''
        }.`
      : 'Sin filtros se descargan las 120.000 transacciones más recientes.';

  const searchFields = (
    <div className="flex flex-col gap-3">
    <SearchFields
      predio={predio}
      setPredio={setPredio}
      rol={rol}
      setRol={handleRolChange}
      ruralRolSearch={ruralRolSearch}
      onLocateRuralRol={locateRuralRol}
      onSelectRuralMatch={selectRuralMatch}
      onClearRuralSearch={clearRuralSearch}
      onAnalizarRural={selectedRuralFeature ? handleAnalizarRural : undefined}
    />
    <VerticesUtmForm onAnalizar={handleAnalizarUtm} />
    </div>
  );

  const filterFields = (
    <FilterFields
      comuna={comuna}
      setComuna={handleComunaChange}
      facets={facets}
      rangoAnios={rangoAnios}
      setRangoAnios={setRangoAnios}
      fechaDesde={fechaDesde}
      setFechaDesde={setFechaDesde}
      fechaHasta={fechaHasta}
      setFechaHasta={setFechaHasta}
      montoMin={montoMin}
      setMontoMin={setMontoMin}
      montoMax={montoMax}
      setMontoMax={setMontoMax}
      montoUnidad={montoUnidad}
      setMontoUnidad={setMontoUnidad}
      supMin={supMin}
      setSupMin={setSupMin}
      supMax={supMax}
      setSupMax={setSupMax}
      destinos={destinos}
      setDestinos={setDestinos}
      exportHref={DESCARGAS_PAUSADAS ? undefined : exportHref}
      exportNote={DESCARGAS_PAUSADAS ? null : exportNote}
      activeCount={activeFilters}
      onClear={clearFilters}
    />
  );

  const statsFields = (
    <StatsFields
      loading={loading}
      stats={stats}
      urlDestinos={urlStatsDestinos(debouncedQs, datasetToken)}
      parcial={baseAtrasada(manifiestoTeselas, facets?.anios)}
      fmtCLP={fmtCLP}
      fmtInt={fmtInt}
    />
  );

  const pageInert = !loaderGone && !loaderSkipped;
  return (
    <>
    {/* Fuera de <main> para cubrir también la cabecera; se desmonta solo. */}
    {!enCaliente && <RetroLoader
      progress={bootProgress}
      done={bootDone}
      total={totalCargador(manifiestoTeselas, datasetCount)}
      skipped={loaderSkipped}
      onSkip={handleSkipLoader}
      onGone={handleLoaderGone}
    />}
    <main
      className="flex flex-1 flex-col md:max-h-screen md:overflow-hidden"
      inert={pageInert}
      aria-busy={pageInert}
    >
      {/* Desktop app shell: the column is capped at the viewport so the layer
          dock (a flex sibling of the map) can never make the whole page grow
          and push the map below the fold — its own body scrolls instead.
          Mobile keeps `min-h` behaviour: the drawer is `fixed` and the page
          may scroll. */}
      {/* Header — una sola fila delgada para que el mapa domine la pantalla */}
      <header className="flex items-center justify-between border-b border-border px-4 py-2.5 md:px-6 md:py-3 ">
        <h1 className="text-[0.65rem] uppercase tracking-[0.18em] opacity-60 md:text-xs">
          SIG de suelo · Datos de consulta pública
        </h1>
        {/* Tres acciones de la misma altura (h-8): una con texto y dos íconos
            circulares de ancho fijo. Ningún hover cambia el ancho de un botón,
            así el grupo nunca se desplaza. */}
        <div className="relative flex items-center gap-2">
          <button
            type="button"
            onClick={handleShare}
            title="Copia un enlace a esta vista: encuadre, capas, mapa base y filtros. Las capas KML propias no se incluyen."
            className="inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-full border border-border px-2.5 text-xs transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary  "
          >
            {ShareIcon}
            <span className="hidden sm:inline">Compartir vista</span>
            <span className="sr-only sm:hidden">Compartir vista</span>
          </button>
          {shareMessage && (
            <div
              role="status"
              className="absolute right-0 top-10 z-(--z-popover) w-max max-w-[min(20rem,calc(100vw-2rem))] rounded-md border border-border bg-[var(--background)] px-3 py-2 text-xs shadow-lg "
            >
              {shareMessage}
            </div>
          )}
          <a
            href="https://github.com/gabrielpantoja-cl/sig.gabrielpantoja.cl"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Código abierto: ver el código fuente en GitHub"
            title="Código abierto · ver en GitHub"
            className="group inline-flex h-8 w-8 items-center justify-center rounded-full border border-border transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary  "
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-[18px] w-[18px] shrink-0 motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out motion-safe:group-hover:rotate-[360deg] motion-safe:group-focus-visible:rotate-[360deg]"
              fill="currentColor"
            >
              <path d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.55.1.76-.24.76-.53v-2.08c-3.1.68-3.76-1.32-3.76-1.32-.5-1.3-1.23-1.65-1.23-1.65-1.01-.7.08-.69.08-.69 1.12.08 1.71 1.15 1.71 1.15 1 .1.78 2.4 3.77 1.7.1-.72.4-1.21.72-1.49-2.48-.28-5.09-1.24-5.09-5.52 0-1.22.44-2.22 1.15-3-.12-.28-.5-1.42.11-2.96 0 0 .94-.3 3.05 1.15a10.6 10.6 0 0 1 5.55 0c2.11-1.45 3.05-1.15 3.05-1.15.61 1.54.23 2.68.11 2.96.72.78 1.15 1.78 1.15 3 0 4.29-2.61 5.24-5.1 5.51.4.35.76 1.03.76 2.08V22c0 .29.2.63.76.53A11.1 11.1 0 0 0 12 .9Z" />
            </svg>
          </a>
          <InfoPanel />
        </div>
      </header>

      {/* Backdrop behind the mobile drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-(--z-drawer-backdrop) bg-black/40 md:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Drawer mobile consolidado: búsqueda + filtros + estadísticas */}
      <section
        className={`fixed inset-x-0 bottom-0 z-(--z-drawer) max-h-[82vh] overflow-y-auto rounded-t-2xl border border-border bg-[var(--background)] px-4 py-4 pb-6 shadow-2xl transition-transform duration-300 md:hidden  ${
          drawerOpen ? 'translate-y-0' : 'translate-y-full'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-base font-medium">Buscar y filtrar</span>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Cerrar"
            className="rounded-md px-2 py-1 text-lg leading-none opacity-60 hover:opacity-100"
          >
            ✕
          </button>
        </div>

        <h2 className="mt-4 text-xs font-semibold uppercase tracking-wide opacity-50">Buscar</h2>
        <div className="mt-2">{searchFields}</div>

        <h2 className="mt-5 border-t border-border pt-4 text-xs font-semibold uppercase tracking-wide opacity-50 ">
          Filtros
        </h2>
        <div className="mt-2">{filterFields}</div>

        <h2 className="mt-5 border-t border-border pt-4 text-xs font-semibold uppercase tracking-wide opacity-50 ">
          Estadísticas
        </h2>
        <div className="mt-2">{statsFields}</div>

        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="mt-5 w-full rounded-md bg-primary py-2.5 text-sm font-medium text-primary-foreground"
        >
          Ver {loading ? '' : fmtInt(stats?.count ?? 0)} resultados en el mapa
        </button>
      </section>

      {/* Layer dock + map: the sidebar lives IN FLOW on the left and pushes
          the map on desktop; on mobile it is a fixed bottom drawer. Both are
          siblings so every `absolute`/`fixed` control positions against the
          right box: map overlays against the section, sidebar controls against
          this container. */}
      <div className="relative flex min-h-0 flex-1 overflow-x-clip">
        <LayersControl
          layerOpacity={layerOpacity}
          onLayerOpacity={(key, value) => setLayerOpacity((previous) => ({ ...previous, [key]: value }))}
          activeId={activePanel}
          onActivate={togglePanel}
          showPoints={showPoints}
          onTogglePoints={setShowPoints}
          showConservadores={showConservadores}
          onToggleConservadores={setShowConservadores}
          conservadoresStatus={conservadoresStatus}
          showHexbins={showHexbins}
          onToggleHexbins={setShowHexbins}
          hexbinStatus={hexbinStatus}
          hexbinDestino={hexbinDestino}
          onHexbinDestino={setHexbinDestino}
          hexbinMinN={hexbinMinN}
          onHexbinMinN={setHexbinMinN}
          hexbinUnidad={hexbinUnidad}
          onHexbinUnidad={setHexbinUnidad}
          showProtected={showProtected}
          onToggleProtected={setShowProtected}
          showUrbanLimit={showUrbanLimit}
          onToggleUrbanLimit={setShowUrbanLimit}
          showComunas={showComunas}
          onToggleComunas={setShowComunas}
          showRedVial={showRedVial}
          onToggleRedVial={setShowRedVial}
          showRedDrenaje={showRedDrenaje}
          onToggleRedDrenaje={setShowRedDrenaje}
          showLineasTransmision={showLineasTransmision}
          onToggleLineasTransmision={setShowLineasTransmision}
          showRedFerroviaria={showRedFerroviaria}
          onToggleRedFerroviaria={setShowRedFerroviaria}
          showSuelos={showSuelos}
          onToggleSuelos={setShowSuelos}
          suelosStatus={suelosStatus}
          showBioclima={showBioclima}
          onToggleBioclima={setShowBioclima}
          bioclimaVariable={bioclimaVariable}
          onBioclimaVariable={setBioclimaVariable}
          showCatastroFruticola={showCatastroFruticola}
          onToggleCatastroFruticola={setShowCatastroFruticola}
          showVegetacional={showVegetacional}
          onToggleVegetacional={setShowVegetacional}
          vegetacionalStatus={vegetacionalStatus}
          showHumedales={showHumedales}
          onToggleHumedales={setShowHumedales}
          humedalesStatus={humedalesStatus}
          showZonificacionPrc={showZonificacionPrc}
          onToggleZonificacionPrc={setShowZonificacionPrc}
          zonificacionPrcStatus={zonificacionPrcStatus}
          showZonificacionPri={showZonificacionPri}
          onToggleZonificacionPri={setShowZonificacionPri}
          zonificacionPriStatus={zonificacionPriStatus}
          showPropiedadesRurales={showPropiedadesRurales}
          onTogglePropiedadesRurales={setShowPropiedadesRurales}
          propiedadesRuralesStatus={propiedadesRuralesStatus}
          showNdviVisual={showNdviVisual}
          onToggleNdviVisual={setShowNdviVisual}
          ndviVisualStatus={ndviVisualStatus}
          showPaisajes={showPaisajes}
          onTogglePaisajes={setShowPaisajes}
          showRelieve={showRelieve}
          onToggleRelieve={setShowRelieve}
          relieveModo={relieveModo}
          onRelieveModo={setRelieveModo}
          relieveStatus={relieveStatus}
          showSiiPredios={showSiiPredios}
          onToggleSiiPredios={setShowSiiPredios}
          siiPrediosStatus={siiPrediosStatus}
          kmlLayers={kmlLayers}
          kmlError={kmlError}
          onAddKmlFiles={addKmlFiles}
          onToggleKml={toggleKml}
          onToggleKmlEtiquetas={toggleKmlEtiquetas}
          onRemoveKml={removeKml}
          onAnalizarKml={handleAnalizarKml}
          onRenameKml={renameKml}
          onSetKmlColor={setKmlColor}
          onShuffleKmlColors={shuffleKmlColors}
          onUseFileKmlColors={applyFileKmlColors}
          onExport={handleExportClick}
          exporting={exporting}
        />

        {/* Mapa a pantalla completa con paneles flotantes */}
        <section className="relative min-h-[70vh] flex-1 md:min-h-0">
          {/* Falla de las transacciones CBR (Neon). Es un aviso, no una capa:
              antes cubría todo el mapa (`inset-0`) y se tragaba los clics, así
              que las capas que sí funcionaban (humedales, suelos, NDVI…)
              quedaban inutilizables. */}
          {error && (
            <div
              role="alert"
              className="absolute left-1/2 top-28 z-(--z-map-overlay) w-[min(30rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-lg border border-red-500/35 bg-[var(--background)]/95 px-3 py-2 text-center md:top-16 text-xs leading-snug text-red-800 shadow-lg backdrop-blur dark:text-red-200"
            >
              <strong>No se pudieron cargar las compraventas.</strong>{' '}
              Las demás capas del mapa siguen disponibles.
            </div>
          )}
          {!error && manifiestoTeselas === 'fallo' && (
            <div
              role="alert"
              className="absolute left-1/2 top-28 z-(--z-map-overlay) w-[min(30rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-lg border border-red-500/35 bg-[var(--background)]/95 px-3 py-2 text-center md:top-16 text-xs leading-snug text-red-800 shadow-lg backdrop-blur dark:text-red-200"
            >
              <strong>No se pudieron dibujar las compraventas en el mapa.</strong>{' '}
              Las estadísticas y las demás capas siguen disponibles.{' '}
              <button
                type="button"
                className="min-h-6 font-semibold underline"
                onClick={() => setManifiestoTeselas('pendiente')}
              >
                Reintentar
              </button>
            </div>
          )}
          <div className="absolute inset-0">
            <MapView
              layerOpacity={layerOpacity}
              points={points}
              manifiestoTeselas={manifiestoTeselas}
              showPoints={showPoints}
              showConservadores={showConservadores}
              onConservadoresStatus={setConservadoresStatus}
              showProtected={showProtected}
              showUrbanLimit={showUrbanLimit}
              showComunas={showComunas}
              showRedVial={showRedVial}
              showRedDrenaje={showRedDrenaje}
              showLineasTransmision={showLineasTransmision}
              showRedFerroviaria={showRedFerroviaria}
              showSuelos={showSuelos}
              onSuelosStatus={setSuelosStatus}
              showBioclima={showBioclima}
              bioclimaVariable={bioclimaVariable}
              showCatastroFruticola={showCatastroFruticola}
              showVegetacional={showVegetacional}
              showHumedales={showHumedales}
              onHumedalesStatus={setHumedalesStatus}
              showZonificacionPrc={showZonificacionPrc}
              onZonificacionPrcStatus={setZonificacionPrcStatus}
              showZonificacionPri={showZonificacionPri}
              onZonificacionPriStatus={setZonificacionPriStatus}
              showPropiedadesRurales={showPropiedadesRurales}
              showNdviVisual={showNdviVisual}
              onNdviVisualStatus={setNdviVisualStatus}
              showPaisajes={showPaisajes}
              showRelieve={showRelieve}
              relieveModo={relieveModo}
              onRelieveStatus={setRelieveStatus}
              showSiiPredios={showSiiPredios}
              onSiiPrediosStatus={setSiiPrediosStatus}
              onVegetacionalStatus={setVegetacionalStatus}
              onPropiedadesRuralesStatus={setPropiedadesRuralesStatus}
              selectedRuralFeature={selectedRuralFeature}
              showHexbins={showHexbins}
              hexbinDestino={hexbinDestino}
              hexbinMinN={hexbinMinN}
              hexbinUnidad={hexbinUnidad}
              hexbinFiltersQs={hexbinFiltersQs}
              onHexbinStatus={setHexbinStatus}
              kmlLayers={kmlLayers}
              basemap={basemap}
              preferencias={preferencias}
              focus={focus}
              encuadre={encuadre}
              initialView={initial.view}
              onViewChange={onViewChange}
              onRenderProgress={handleRenderProgress}
              onRenderComplete={handleRenderComplete}
              mapExportRef={mapExportRef}
              rasterRetryNonce={rasterRetryNonce}
              onAnalizarPredio={handleAnalizarPredio}
              predioGeometry={predioGeometry}
              fichaPredio={fichaPredio}
            />
          </div>
          {/* Carga en segundo plano tras «Saltar»: avance y aviso de término. */}
          {loaderSkipped && !error && manifiestoTeselas !== 'fallo' && (!bootDone || loadedNotice) && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute left-1/2 top-28 z-(--z-map-overlay) -translate-x-1/2 whitespace-nowrap rounded-full border border-border bg-[var(--background)]/95 px-3 py-1.5 text-xs shadow-lg backdrop-blur md:top-16 "
            >
              {bootDone ? (
                <>
                  <span aria-hidden="true" className="mr-1 text-primary">✓</span>
                  {fmtInt(totalCargador(manifiestoTeselas, datasetCount) ?? points.length)} transacciones cargadas
                </>
              ) : (
                <>
                  <span aria-hidden="true" className="mr-1 inline-block animate-pulse">◌</span>
                  Cargando transacciones en segundo plano · {Math.min(99, bootProgress)} %
                </>
              )}
            </div>
          )}

          {exportError && (
            <div
              role="alert"
              className="absolute bottom-32 left-1/2 z-(--z-map-overlay) w-[min(34rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-lg border border-red-500/35 bg-[var(--background)]/95 px-3 py-2 text-xs leading-snug text-red-800 shadow-lg backdrop-blur dark:text-red-200"
            >
              <div className="flex items-start justify-between gap-2">
                <p>
                  <strong>No se pudo generar el PNG.</strong>{' '}
                  La vista del mapa sigue intacta; puedes reintentar o apagar
                  alguna capa antes de exportar.
                  <span className="mt-1 block opacity-70">Detalle: {exportError}</span>
                </p>
                <button
                  type="button"
                  onClick={() => setExportError(null)}
                  aria-label="Descartar el aviso de error de exportación"
                  className="-mr-1 -mt-1 rounded px-1.5 text-base leading-none opacity-60 hover:opacity-100"
                >
                  ×
                </button>
              </div>
            </div>
          )}

          <KmlDropOverlay
            arrastrando={arrastrandoArchivos}
            importando={kmlImportando}
            aviso={kmlAviso}
            onDescartar={descartarKmlAviso}
          />

          {/* Estado de las capas remotas encendidas: carga, zoom, pausa y caídas
              del servicio, con «Reintentar». Reemplaza los avisos de error
              sueltos por capa, que se pisaban entre sí. */}
          <MapLayerStatus
            notices={mapLayerNotices}
            onRetry={() => setRasterRetryNonce((n) => n + 1)}
            onOpenLayers={() => {
              setDrawerOpen(false);
              setActivePanel('layers');
            }}
          />

          {/* Geocoder mobile: barra flotante sobre el mapa, a la derecha del zoom */}
          <div className="absolute left-14 right-3 top-3 z-(--z-map-ui) md:hidden">
            <GeocoderSearch onSelect={handleGeocode} />
          </div>

          {/* Panel cluster at top-left, next to the zoom control (desktop).
              `right-3` bounds the row so `flex-wrap` can drop the chips to a
              second line when the 320 px layer dock squeezes the map area at
              the md breakpoint, instead of overflowing off-screen. */}
          <div className="absolute left-14 right-3 top-3 z-(--z-map-ui) hidden items-start gap-2 flex-wrap md:flex">
            <GeocoderSearch onSelect={handleGeocode} className="w-72" />

            <MapPanel
              id="search"
              activeId={activePanel}
              onActivate={togglePanel}
              icon={SearchIcon}
              label="Buscar"
              badge={activeSearch}
              widthClassName="w-72"
            >
              {searchFields}
            </MapPanel>

            <MapPanel
              id="filters"
              activeId={activePanel}
              onActivate={togglePanel}
              icon={FilterIcon}
              label="Filtros"
              badge={activeFilters}
              widthClassName="w-80"
            >
              {filterFields}
            </MapPanel>

            <MapPanel
              id="stats"
              activeId={activePanel}
              onActivate={togglePanel}
              icon={StatsIcon}
              label="Estadísticas"
              widthClassName="w-72"
            >
              <p className="mb-2 text-xs opacity-60">
                {loading ? 'Cargando…' : `${fmtInt(stats?.count ?? 0)} transacciones en la selección`}
              </p>
              {statsFields}
            </MapPanel>

          </div>

          {/* Ficha del predio: panel flotante arriba a la derecha. z-(--z-map-popover) = igual
              que los dropdowns; la pestaña de capas (850) y el drawer móvil
              (1100) siguen por sobre él y siguen siendo clicables. */}
          {predioGeometry && (
            <div className="absolute right-3 top-24 z-(--z-map-popover) max-h-[calc(100vh-7rem)] w-[min(26rem,calc(100%-1.5rem))] overflow-y-auto md:top-14">
              <FichaPredioPanel
                geometry={predioGeometry}
                origen={predioAnalizado?.origen ?? ''}
                desdeUtm={predioAnalizado?.desdeUtm ?? false}
                capturarMapa={capturarMapaPredio}
                onFicha={setFichaPredio}
                onCerrar={cerrarFicha}
              />
            </div>
          )}
          {/* Datos nuevos en el servidor. Se OFRECE, nunca se aplica solo:
              recargar el conjunto en medio de una lectura cambiaría los
              puntos bajo el cursor. Al aceptar se vuelve a pedir en sitio —
              filtros, encuadre y capas KML quedan intactos, a diferencia del
              aviso de despliegue nuevo (`UpdateNotice`), que sí recarga. */}
          {datosNuevos && !loading && (
            <div
              role="status"
              aria-live="polite"
              className="absolute bottom-20 left-1/2 z-(--z-map-action) flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-primary/60 bg-[var(--background)]/97 py-1.5 pl-3.5 pr-1.5 text-xs shadow-lg backdrop-blur md:bottom-9"
            >
              <span>
                Hay datos nuevos
                <span className="ml-1 tabular-nums opacity-70">
                  ({datosNuevos.hasta > datosNuevos.desde ? '+' : ''}
                  {fmtInt(datosNuevos.hasta - datosNuevos.desde)} transacciones)
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  track('data_refresh');
                  recargarDatos();
                }}
                className="rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                Actualizar
              </button>
            </div>
          )}

          {/* Selector de mapa base: esquina inferior izquierda, sobre la barra
              de escala de Leaflet — el lugar donde Google Maps y los visores SIG
              ponen este control. En mobile sube para no chocar con el FAB. */}
          <div className="absolute bottom-20 left-3 z-(--z-map-ui) flex items-end gap-2 md:bottom-9">
            <BasemapSwitcher value={basemap} onChange={handleBasemap} />
            <PreferenciasMapa value={preferencias} />
          </div>

          {/* Mobile FAB: opens the consolidated drawer. Any floating panel is
              closed first so two open layers never stack. */}
          <button
            type="button"
            onClick={() => {
              setActivePanel(null);
              setDrawerOpen(true);
            }}
            className="fixed bottom-4 left-1/2 z-(--z-map-ui) inline-flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-[var(--background)]/95 px-4 py-2.5 text-sm font-medium shadow-lg backdrop-blur md:hidden "
          >
            {FilterIcon}
            Buscar y filtrar
            {activeFilters + activeSearch > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground">
                {activeFilters + activeSearch}
              </span>
            )}
          </button>
        </section>
      </div>
    </main>
    </>
  );
}
