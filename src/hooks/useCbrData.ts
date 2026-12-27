'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DATASET_POLL_MS,
  withDataset,
  type DatasetVersion,
} from '@/lib/dataset';
import {
  guardarFacetasRam,
  guardarPersistente,
  guardarRam,
  leerPersistente,
  leerRam,
} from '@/lib/cbr-cache';
import { fetchWithStallRetry } from '@/lib/fetch-stall';
import { fetchSnapshotPoints, PUNTOS_URL } from '@/lib/points-snapshot';
import type { Facets, MapPoint, Stats } from '@/lib/types';

/**
 * Descarga una parte de /api/points reportando el avance real de bytes. Si la
 * parte se queda sin datos 15 s se cancela y se reintenta (ver
 * `lib/fetch-stall.ts`): antes una parte colgada dejaba el mapa trabado.
 */
async function fetchPointsWithProgress(
  url: string,
  signal: AbortSignal,
  onProgress: (frac: number) => void,
): Promise<MapPoint[]> {
  const buf = await fetchWithStallRetry(url, { signal, onProgress });
  return JSON.parse(new TextDecoder().decode(buf)) as MapPoint[];
}

/**
 * Partes en que se pide /api/points. El conjunto completo (~61 MB en nov-2026)
 * supera lo que la CDN de Vercel cachea (~10 MB por respuesta) y era MISS en
 * cada visita; en 8 partes cada respuesta queda en ~7,6 MB y se cachea. Las partes se piden en paralelo
 * (HTTP/2) y son disjuntas, así que concatenarlas da el conjunto completo.
 */
const POINT_PARTS = 8;
/** Partes a la vez: las 8 juntas dejaban sin conexiones a la base de lectura. */
const PARTES_A_LA_VEZ = 2;

/** Descarga las partes, de a `PARTES_A_LA_VEZ`; el avance es el de los bytes de todas. */
async function fetchPointParts(
  suffix: string,
  signal: AbortSignal,
  onProgress: (frac: number) => void,
): Promise<MapPoint[]> {
  const fracs = new Array<number>(POINT_PARTS).fill(0);
  const sep = suffix ? '&' : '?';
  const parts = new Array<MapPoint[]>(POINT_PARTS);
  let siguiente = 0;
  const bajar = async () => {
    while (siguiente < POINT_PARTS) {
      const i = siguiente++;
      parts[i] = await fetchPointsWithProgress(
        `/api/points${suffix}${sep}part=${i}&parts=${POINT_PARTS}`,
        signal,
        (frac) => {
          fracs[i] = frac;
          onProgress(fracs.reduce((a, b) => a + b, 0) / POINT_PARTS);
        },
      );
    }
  };
  await Promise.all(Array.from({ length: PARTES_A_LA_VEZ }, bajar));
  return parts.flatMap((p) => (Array.isArray(p) ? p : []));
}

/**
 * Puntos para un juego de filtros. Sin filtros, la única fuente es el archivo
 * estático publicado (`lib/points-snapshot.ts`): si falla, es un error y no se
 * pide el conjunto completo a la base (solo un despliegue sin archivo
 * configurado usa /api/points). Con filtros, /api/points (el filtrado sigue en
 * el servidor). El archivo puede ir hasta un día detrás de la base: es el
 * mismo atraso que la copia de respaldo.
 */
async function fetchPoints(
  debouncedQs: string,
  suffix: string,
  signal: AbortSignal,
  onProgress: (frac: number) => void,
): Promise<{ points: MapPoint[]; json?: Uint8Array }> {
  if (!debouncedQs && PUNTOS_URL) {
    const { points, json } = await fetchSnapshotPoints(PUNTOS_URL, signal, onProgress);
    return { points, json };
  }
  return { points: await fetchPointParts(suffix, signal, onProgress) };
}

/** Huella del conjunto; `null` si el sondeo falló (la red, un 429, un 500). */
async function fetchDatasetVersion(): Promise<DatasetVersion | null> {
  try {
    const res = await fetch('/api/dataset');
    if (!res.ok) return null;
    const info = (await res.json()) as DatasetVersion;
    return typeof info?.token === 'string' ? info : null;
  } catch {
    return null;
  }
}

/**
 * Espera antes de copiar el conjunto a IndexedDB: comprimir ~60 MB compite
 * con el pintado de los marcadores, así que se hace cuando el mapa ya está.
 */
const PERSIST_DELAY_MS = 4_000;
/**
 * A nivel de módulo, no del componente: si el usuario se va a `/terminos`
 * antes de que venza, la copia igual se guarda. Una carga nueva reemplaza la
 * pendiente.
 */
let persistTimer: ReturnType<typeof setTimeout> | undefined;

export interface CbrDataCallbacks {
  /** Avance 0..1 de la descarga de /api/points. */
  onDownloadProgress?: (fraction: number) => void;
  /** Puntos y estadísticas listos (falta pintarlos en el mapa). */
  /**
   * Dataset decodificado; `count` = transacciones recibidas (puede ser 0).
   * `desdeCache`: vino de la caché del navegador (RAM o IndexedDB), no de la red.
   */
  onDecoded?: (count: number, desdeCache: boolean) => void;
  /** Falló la carga del query vigente. */
  onError?: () => void;
}

/**
 * Datos CBR de la página: facetas y puntos + estadísticas para el query de
 * filtros vigente (`debouncedQs`, ya sin `?`).
 *
 * ## Versión del conjunto (`ds`)
 *
 * Antes de pedir nada se resuelve la huella del conjunto en `/api/dataset` y
 * se adjunta como `?ds=<token>` a puntos, estadísticas y facetas. El token es
 * parte de la clave de caché del CDN: mientras los datos no cambian todo se
 * sirve desde el borde, y en cuanto entra una carga nueva la clave cambia sola
 * y la respuesta vuelve a salir de Neon. Sin esto, `/api/points` sin filtros
 * —la ruta caliente, `s-maxage=3600` + `stale-while-revalidate=86400`— podía
 * servir durante un día la copia anterior a la carga, mientras cualquier
 * filtro, al cambiar la clave de caché, mostraba los datos nuevos: el mapa
 * parecía esconder los años antiguos hasta que se filtraba. Ver
 * `lib/dataset.ts`.
 *
 * Si `/api/dataset` falla no se bloquea nada: se carga sin token, es decir con
 * el comportamiento de caché anterior.
 *
 * ## Datos nuevos sin recargar
 *
 * El sondeo sigue corriendo con la pestaña visible, pero NUNCA recarga solo:
 * hacerlo en medio de una lectura botaría el encuadre y la vista. Expone
 * `datosNuevos` para que la página lo ofrezca, y `recargarDatos()` vuelve a
 * pedir el conjunto en sitio, conservando filtros, encuadre y capas KML.
 *
 * loading/error se DERIVAN comparando lo pedido con lo resuelto/fallido (nada
 * de setState sincrónico dentro del efecto de fetch): si lo cargado no
 * corresponde al filtro Y a la versión actuales, estamos cargando. Los
 * callbacks se leen de un ref, así cambiarlos no relanza la descarga de ~31 MB.
 *
 * ## Caché del navegador (`lib/cbr-cache.ts`)
 *
 * Al montar, si la RAM tiene el conjunto de estos filtros, todo arranca desde
 * ahí, sin descarga ni loader (volver de `/terminos` al mapa). Si no, y el
 * query es el completo, se lee IndexedDB EN PARALELO con el primer sondeo: si
 * hay copia se muestra de inmediato y el sondeo verifica después. Si su token
 * quedó atrás, se ofrece «Hay datos nuevos» como con cualquier carga nueva
 * (nunca se recarga solo); si el sondeo ya respondió otro token antes de leer
 * el disco, la copia se descarta y se descarga. Lo que llega por la red se
 * guarda en RAM y, el conjunto completo, en IndexedDB.
 */
export function useCbrData(
  debouncedQs: string,
  callbacks: CbrDataCallbacks = {},
  /**
   * `sinPuntos`: la capa de teselas dibuja el mapa, así que no se descarga el
   * conjunto de puntos (solo estadísticas y facetas). Con unas 460 mil
   * transacciones el clúster pesaría ~130 MB. Sigue en `true` si las teselas
   * fallan: el mapa queda sin transacciones y la página lo avisa.
   */
  { sinPuntos = false }: { sinPuntos?: boolean } = {},
) {
  // Al remontar con el mismo query, todo arranca desde la caché de módulo:
  // `loadedKey` ya coincide con la clave, así que no hay descarga ni loader.
  const [initial] = useState(() => leerRam(debouncedQs));
  const [facets, setFacets] = useState<Facets | null>(initial?.facets ?? null);
  const [points, setPoints] = useState<MapPoint[]>(initial?.points ?? []);
  const [stats, setStats] = useState<Stats | null>(initial?.stats ?? null);
  const [loadedKey, setLoadedKey] = useState<string | null>(
    initial ? `${initial.version?.token ?? ''}|${initial.qs}` : null,
  );
  const [errorKey, setErrorKey] = useState<string | null>(null);
  // Clave servida desde la caché: el efecto de puntos la salta una vez.
  const fromCache = useRef(loadedKey);

  // `aplicada` es la versión con la que se cargó lo que está en pantalla;
  // `ultima` es la que reporta el servidor ahora. Que difieran es justamente
  // la señal de «hay datos nuevos». `sondeada` evita pedir los ~31 MB antes
  // de saber el token: hacerlo sembraría la caché con la clave sin `ds`.
  const [aplicada, setAplicada] = useState<DatasetVersion | null>(initial?.version ?? null);
  const [ultima, setUltima] = useState<DatasetVersion | null>(initial?.version ?? null);
  const [sondeada, setSondeada] = useState(initial != null);
  // Lectura de IndexedDB pendiente: solo sin RAM y para el conjunto completo.
  // Mientras dure, no se descarga nada (sería bajar lo que quizás ya está).
  const [discoPendiente, setDiscoPendiente] = useState(initial == null && debouncedQs === '' && !sinPuntos);
  const ultimaRef = useRef(ultima);
  useEffect(() => {
    ultimaRef.current = ultima;
  });

  const callbacksRef = useRef(callbacks);
  useEffect(() => {
    callbacksRef.current = callbacks;
  });

  // Primer sondeo + reintento periódico con la pestaña visible. El primer
  // resultado se ADOPTA (aplicada = ultima): solo los posteriores pueden
  // marcar «datos nuevos». El ciclo es uno solo y encadenado, como en
  // `UpdateNotice`, para que dos sondeos no se solapen con la red lenta.
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;

    const tick = async () => {
      if (stopped) return;
      if (document.visibilityState === 'visible') {
        const info = await fetchDatasetVersion();
        if (stopped) return;
        if (info) {
          setUltima(info);
          // Sin versión aplicada todavía (primer sondeo, o uno que falló y
          // dejó al mapa en el modo sin token) se adopta sin avisar: no hay
          // «datos nuevos» contra los que comparar.
          setAplicada((prev) => prev ?? info);
        }
        setSondeada(true);
      }
      if (!stopped) timer = setTimeout(tick, DATASET_POLL_MS);
    };
    timer = setTimeout(tick, 0);

    // Volver a una pestaña olvidada es cuando más probable es que la carga de
    // datos haya terminado: se comprueba de inmediato.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Lectura única de IndexedDB al montar. Corre en paralelo con el sondeo.
  useEffect(() => {
    if (!discoPendiente) return;
    let vigente = true;
    void leerPersistente().then((entry) => {
      if (!vigente) return;
      // Si el sondeo ya dio otro token, la copia es de una publicación vieja.
      const actual = ultimaRef.current?.token;
      if (entry && entry.version && (actual == null || actual === entry.version.token)) {
        const v = entry.version;
        setPoints(entry.points);
        setStats(entry.stats);
        if (entry.facets) setFacets(entry.facets);
        setAplicada(v);
        setUltima((u) => u ?? v);
        setLoadedKey(`${v.token}|`);
        fromCache.current = `${v.token}|`;
        guardarRam(entry);
        callbacksRef.current.onDecoded?.(entry.points.length, true);
      }
      setDiscoPendiente(false);
    });
    return () => {
      vigente = false;
    };
    // Solo al montar: `discoPendiente` pasa a false una vez y no vuelve.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const listo = sondeada && !discoPendiente;
  const token = aplicada?.token ?? null;
  // Facetas más recientes, para guardarlas junto a los puntos en la caché
  // (pueden llegar antes o después que ellos).
  const facetsRef = useRef(facets);
  useEffect(() => {
    facetsRef.current = facets;
  });
  // Clave de lo pedido: filtros Y versión. Cambiar cualquiera de las dos es
  // una carga nueva, y `loading` se deriva de comparar esta clave con la
  // resuelta — así el aviso de carga también cubre el refresco de datos.
  const key = `${token ?? ''}|${debouncedQs}${sinPuntos ? '|t' : ''}`;

  // Facetas: también van por versión, si no el histograma de años y la lista
  // de comunas seguirían describiendo el conjunto viejo tras una carga.
  useEffect(() => {
    if (!listo) return;
    // Ya en pantalla desde la caché (RAM al montar, o IndexedDB): no se piden.
    const enCache = leerRam(debouncedQs);
    if (enCache?.facets && enCache.facets === facetsRef.current && (enCache.version?.token ?? null) === token) {
      return;
    }
    const ctrl = new AbortController();
    const qs = withDataset('', token);
    fetch(`/api/facets${qs ? `?${qs}` : ''}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((f: Facets) => {
        setFacets(f);
        guardarFacetasRam(token, f);
      })
      .catch(() => {});
    return () => ctrl.abort();
    // Las facetas no dependen de los filtros: `debouncedQs` solo elige qué
    // entrada de RAM mirar al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, token]);

  // Fetch points + stats whenever the (debounced) filters or the dataset
  // version change.
  const reqId = useRef(0);
  useEffect(() => {
    if (!listo) return;
    const id = ++reqId.current;
    const ctrl = new AbortController();

    const qs = withDataset(debouncedQs, token);
    const suffix = qs ? `?${qs}` : '';
    const pedida = `${token ?? ''}|${debouncedQs}${sinPuntos ? '|t' : ''}`;
    if (fromCache.current === pedida) {
      // Ya en pantalla desde la caché: solo se avisa al loader de arranque.
      // No se limpia aquí (StrictMode corre el efecto dos veces); se limpia
      // en cuanto se pide cualquier otra clave.
      callbacksRef.current.onDecoded?.(points.length, true);
      return;
    }
    fromCache.current = null;
    const version = aplicada;
    Promise.all([
      sinPuntos
        ? Promise.resolve({ points: [] as MapPoint[] })
        : fetchPoints(debouncedQs, suffix, ctrl.signal, (frac) => {
            callbacksRef.current.onDownloadProgress?.(frac);
          }),
      fetch(`/api/stats${suffix}`, { signal: ctrl.signal }).then((r) =>
        r.ok ? r.json() : Promise.reject(),
      ),
    ])
      .then(([res, st]: [{ points: MapPoint[]; json?: Uint8Array }, Stats]) => {
        if (id !== reqId.current) return;
        const pts = Array.isArray(res.points) ? res.points : [];
        callbacksRef.current.onDecoded?.(pts.length, false);
        setPoints(pts);
        setStats(st);
        setLoadedKey(pedida);
        const entry = { version, qs: debouncedQs, points: pts, stats: st, facets: facetsRef.current };
        // Sin puntos no hay conjunto que guardar: la caché quedaría con un
        // arreglo vacío que el modo clúster tomaría por bueno.
        if (sinPuntos) return;
        guardarRam(entry);
        if (debouncedQs === '' && version) {
          // Con las facetas que hayan llegado para entonces (van en la RAM).
          clearTimeout(persistTimer);
          persistTimer = setTimeout(() => {
            void guardarPersistente(leerRam('') ?? entry, res.json);
          }, PERSIST_DELAY_MS);
        }
      })
      .catch(() => {
        if (ctrl.signal.aborted || id !== reqId.current) return;
        setErrorKey(pedida);
        callbacksRef.current.onError?.();
      });

    return () => ctrl.abort();
    // `points` y `aplicada` se leen solo como instantánea (aviso desde caché y
    // versión a guardar); `token` ya representa a `aplicada` en las deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, token, debouncedQs, sinPuntos]);

  /** Vuelve a pedir el conjunto con la versión nueva, sin recargar la página. */
  const recargarDatos = useCallback(() => {
    setUltima((info) => {
      if (info) setAplicada(info);
      return info;
    });
  }, []);

  const error = errorKey != null && errorKey === key;
  const loading = !error && loadedKey !== key;

  // Hay datos nuevos cuando el servidor reporta una huella distinta de la que
  // está en pantalla. `aplicada` siempre existe aquí salvo que el sondeo haya
  // fallado desde el inicio, caso en que no hay nada que comparar.
  const datosNuevos =
    ultima != null && aplicada != null && ultima.token !== aplicada.token
      ? { desde: aplicada.count, hasta: ultima.count }
      : null;

  return {
    facets,
    points,
    stats,
    loading,
    error,
    /** Token de la versión en pantalla; `null` si el sondeo falló. */
    datasetToken: token,
    /** Transacciones geolocalizadas del conjunto en pantalla; `null` si el sondeo falló. */
    datasetCount: aplicada?.count ?? null,
    /** Diferencia pendiente de aplicar, o `null` si estamos al día. */
    datosNuevos,
    recargarDatos,
  };
}
