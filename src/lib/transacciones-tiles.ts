import L from 'leaflet';
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { marcarClicConsumido } from '@/lib/clic-consumido';
import { cbrDotRadius, paintCbrDot, paintCbrRing } from '@/lib/cbr-points';
import { predicadoFiltros, type PuntoFiltrable } from '@/lib/filtros-cliente';
import { buildPopup } from '@/lib/map-popups';
import type { MapPoint } from '@/lib/types';
import {
  propsAOrigen,
  propsAPunto,
  TILES_BASE,
  ZOOM_MAX_TESELAS,
  type PropsTesela,
  type PuntoConOrigen,
  type TilesManifest,
} from '@/lib/transacciones-manifest';
import {
  agrupar,
  AVISO_MUESTRA,
  avisoFiltrosInexactos,
  contadorGrupos,
  esGrupoPrecalculado,
  filtrosInexactos,
  parsePares,
  posicionEnTesela,
  textoConteo,
  unirNombres,
  unirSinDuplicar,
  ZOOM_PUNTOS,
  ZOOM_SUELTOS,
  type Grupo,
  type GrupoPrecalculado,
  type Item,
} from '@/lib/transacciones-grupos';

export { fetchTilesManifest, parseTilesManifest, type TilesManifest } from '@/lib/transacciones-manifest';

const ZOOM_MIN_TESELAS = 4;
/** Margen dibujado fuera de la vista: al arrastrar, los anillos del borde ya están pintados. */
const PAD = 128;
const RADIO_CLIC = 8;
const LRU_MAX = 300;
const POR_PAGINA = 8;

/**
 * Transacciones desde un PMTiles en R2, dibujadas como los anillos del clúster
 * de antes pero sin bajar el conjunto completo al navegador.
 *
 * - `tiles.json` dice cuál es el archivo vigente (lo escribe el publicador; el
 *   `.pmtiles` es inmutable y su nombre lleva el token). Contrato de capas en
 *   `docs/teselas-transacciones.md`.
 * - z4–11: capa `grupos`, ya contados por el publicador por (comuna, celda).
 *   Un `.pmtiles` anterior trae ahí una muestra adelgazada sin conteo: se
 *   dibuja como puntos sueltos, sin tooltip de cantidad (sería falso).
 * - z12–14: capa `alta` con todos los puntos; se agrupan aquí
 *   (`agrupar`, grilla fija del mundo). Sobre z14 se lee la z14 que contiene
 *   la vista. Desde z18 cada transacción es un punto, como el clúster.
 * - UN canvas por vista (no uno por tesela: los anillos no se cortan en los
 *   bordes), con `PAD` px de margen, que se mueve con el mapa al arrastrar y
 *   se repinta en `moveend` o al llegar una tesela. En el zoom animado se
 *   escala como el renderer canvas de Leaflet.
 * - Las teselas decodificadas quedan en un LRU: redibujar al filtrar o al
 *   volver a un zoom no relee ni reparsea PBF.
 */

/** Punto decodificado (Mercator normalizado) con sus atributos. */
interface PuntoTesela {
  X: number;
  Y: number;
  id: string;
  props: PropsTesela;
  filtro: PuntoFiltrable;
}

interface GrupoTesela extends GrupoPrecalculado {
  X: number;
  Y: number;
}

interface TeselaLeida {
  puntos: PuntoTesela[];
  grupos: GrupoTesela[];
}

type Ref = { punto: PuntoTesela; grupo?: undefined } | { grupo: GrupoTesela; punto?: undefined };

/** Lo pintado, en coordenadas de capa (estables al arrastrar; se recalculan al cambiar de zoom). */
interface Dibujado {
  lx: number;
  ly: number;
  r: number;
  n: number;
  grupo: Grupo<Ref>;
}

type Modo = 'grupos' | 'sueltos' | 'muestra';

function decodificar(data: ArrayBuffer, z: number, x: number, y: number): TeselaLeida {
  const tile = new VectorTile(new PbfReader(new Uint8Array(data)));
  const out: TeselaLeida = { puntos: [], grupos: [] };
  for (const nombre of Object.keys(tile.layers)) {
    const capa = tile.layers[nombre];
    for (let i = 0; i < capa.length; i++) {
      const f = capa.feature(i);
      const g = f.loadGeometry()[0]?.[0];
      if (!g) continue;
      // Fuera de [0, extent) es el buffer: ese punto ya cuenta en su tesela vecina.
      const pos = posicionEnTesela(z, x, y, g.x, g.y, capa.extent);
      if (!pos) continue;
      const props = f.properties as PropsTesela;
      if (esGrupoPrecalculado(props)) {
        const pares = parsePares(props.pares as string);
        if (pares) out.grupos.push({ ...pos, comuna: props.comuna as string, n: props.n as number, pares });
        continue;
      }
      const s = (k: string) => (typeof props[k] === 'string' ? (props[k] as string) : null);
      const n = (k: string) => (typeof props[k] === 'number' ? (props[k] as number) : null);
      out.puntos.push({
        ...pos,
        id: String(props.id ?? `${z}/${x}/${y}/${nombre}-${i}`),
        props,
        filtro: {
          comuna: s('comuna') ?? '', fechaEscritura: s('fechaEscritura'), fechaInscripcion: s('fechaInscripcion'),
          monto: n('monto'), montoUf: n('montoUf'), superficie: n('superficie'), destino: s('destino'),
          predio: s('predio'), rol: s('rol'),
        },
      });
    }
  }
  return out;
}

export class TransaccionesLayer extends L.Layer {
  private archivo: PMTiles;
  private cache = new Map<string, Promise<TeselaLeida>>();
  private leidas = new Map<string, TeselaLeida>();
  private predicado: ((p: PuntoFiltrable) => boolean) | null = null;
  private contador: ((g: GrupoPrecalculado) => number) | null = null;
  private inexactos: string[] = [];
  private canvas: HTMLCanvasElement | null = null;
  private dibujados: Dibujado[] = [];
  private modo: Modo = 'grupos';
  private centro: L.LatLng | null = null;
  private zoomDibujo = 0;
  private animando = false;
  private raf = 0;
  private rafMover = 0;
  private cursorPropio = false;
  private tooltip = L.tooltip({ direction: 'top', opacity: 0.95, className: 'cbr-conteo' });
  private aviso: string | null = null;
  /** Avisa al hook cuando cambia el aviso de filtros (null = sin aviso). */
  onAviso: ((texto: string | null) => void) | null = null;

  constructor(manifest: TilesManifest, options?: L.LayerOptions) {
    super({ pane: 'overlayPane', ...options });
    this.archivo = new PMTiles(TILES_BASE + manifest.file);
  }

  /** Cambia los filtros (query de `/api/*`, sin `?`) y redibuja desde el LRU; el llamador aplica el debounce. */
  setFiltro(qs: string) {
    this.predicado = predicadoFiltros(qs);
    this.contador = contadorGrupos(qs);
    this.inexactos = filtrosInexactos(qs);
    this.programar();
  }

  /** Al frente del overlayPane: el orden del DOM es el del PNG exportado. */
  bringToFront(): this {
    const pane = this.canvas?.parentNode;
    if (pane && this.canvas) pane.appendChild(this.canvas);
    return this;
  }

  /** Tesela ya leída, o `undefined` mientras llega (la pide y redibuja al llegar). */
  private tesela(z: number, x: number, y: number): TeselaLeida | undefined {
    const k = `${z}/${x}/${y}`;
    const hit = this.cache.get(k);
    if (hit) {
      this.cache.delete(k);
      this.cache.set(k, hit);
      return this.leidas.get(k);
    }
    const p = this.archivo
      .getZxy(z, x, y)
      .then((r) => {
        const t = r?.data ? decodificar(r.data, z, x, y) : { puntos: [], grupos: [] };
        if (this.cache.get(k) === p) {
          this.leidas.set(k, t);
          this.programar();
        }
        return t;
      })
      .catch((err: unknown) => {
        // Se reintenta en el próximo repintado (moveend o filtro), no en bucle.
        if (this.cache.get(k) === p) this.cache.delete(k);
        throw err;
      });
    p.catch(() => {});
    this.cache.set(k, p);
    while (this.cache.size > LRU_MAX) {
      const viejo = this.cache.keys().next().value as string;
      this.cache.delete(viejo);
      this.leidas.delete(viejo);
    }
    return undefined;
  }

  private programar() {
    if (this.raf || !this._map) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.dibujar();
    });
  }

  private setAviso(texto: string | null) {
    if (texto === this.aviso) return;
    this.aviso = texto;
    this.onAviso?.(texto);
  }

  private dibujar() {
    const map = this._map;
    const canvas = this.canvas;
    if (!map || !canvas) return;
    const size = map.getSize();
    const z = map.getZoom();
    const zi = Math.round(z);
    const w = size.x + 2 * PAD;
    const h = size.y + 2 * PAD;
    const dpr = window.devicePixelRatio || 1;
    const topLeft = map.containerPointToLayerPoint([-PAD, -PAD]);
    L.DomUtil.setPosition(canvas, topLeft);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    this.centro = map.getCenter();
    this.zoomDibujo = z;
    this.dibujados = [];
    if (zi < ZOOM_MIN_TESELAS) {
      this.setAviso(null);
      return;
    }

    // Teselas que cubren la vista más el margen, en la grilla del zoom de datos.
    const tz = Math.min(zi, ZOOM_MAX_TESELAS);
    const pb = map.getPixelBounds();
    if (!pb.min || !pb.max) return;
    const pmin = pb.min;
    const pmax = pb.max;
    const f = 2 ** (zi - z);
    const ts = 256 * 2 ** (zi - tz);
    const nT = 2 ** tz;
    const x0 = Math.max(0, Math.floor(((pmin.x - PAD) * f) / ts));
    const x1 = Math.min(nT - 1, Math.floor(((pmax.x + PAD) * f) / ts));
    const y0 = Math.max(0, Math.floor(((pmin.y - PAD) * f) / ts));
    const y1 = Math.min(nT - 1, Math.floor(((pmax.y + PAD) * f) / ts));
    const leidas: TeselaLeida[] = [];
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const t = this.tesela(tz, tx, ty);
        if (t) leidas.push(t);
      }
    }

    let grupos: Grupo<Ref>[];
    if (zi >= ZOOM_PUNTOS || !leidas.some((t) => t.grupos.length > 0)) {
      const legado = zi < ZOOM_PUNTOS;
      const pred = this.predicado;
      const puntos = unirSinDuplicar(leidas.map((t) => t.puntos)).filter((p) => !pred || pred(p.filtro));
      const items: Item<Ref>[] = puntos.map((p) => ({ X: p.X, Y: p.Y, peso: 1, ref: { punto: p } }));
      if (legado || zi >= ZOOM_SUELTOS) {
        this.modo = legado ? 'muestra' : 'sueltos';
        grupos = items.map((it) => ({ X: it.X, Y: it.Y, n: 1, refs: [it.ref], minX: it.X, minY: it.Y, maxX: it.X, maxY: it.Y }));
      } else {
        this.modo = 'grupos';
        grupos = agrupar(items, zi);
      }
      this.setAviso(legado && pred ? AVISO_MUESTRA : null);
    } else {
      this.modo = 'grupos';
      const cuenta = this.contador;
      const items: Item<Ref>[] = [];
      for (const t of leidas) {
        for (const g of t.grupos) items.push({ X: g.X, Y: g.Y, peso: cuenta ? cuenta(g) : g.n, ref: { grupo: g } });
      }
      grupos = agrupar(items, zi);
      this.setAviso(avisoFiltrosInexactos(this.inexactos));
    }

    const escala = 256 * 2 ** z;
    const ox = pmin.x - PAD;
    const oy = pmin.y - PAD;
    const radioPunto = cbrDotRadius(zi);
    for (const g of grupos) {
      const cx = g.X * escala - ox;
      const cy = g.Y * escala - oy;
      if (cx < -30 || cy < -30 || cx > w + 30 || cy > h + 30) continue;
      let r: number;
      if (g.n === 1) {
        paintCbrDot(ctx, cx, cy, radioPunto);
        r = radioPunto;
      } else {
        r = paintCbrRing(ctx, cx, cy, g.n);
      }
      this.dibujados.push({ lx: cx + topLeft.x, ly: cy + topLeft.y, r, n: g.n, grupo: g });
    }
  }

  /** El anillo o punto más cercano bajo el puntero (zona de clic con mínimo cómodo). */
  private cercano(lp: L.Point): Dibujado | null {
    let mejor: Dibujado | null = null;
    let dm = Infinity;
    for (const d of this.dibujados) {
      const dist = Math.hypot(d.lx - lp.x, d.ly - lp.y);
      if (dist <= Math.max(d.r, RADIO_CLIC) + 2 && dist < dm) {
        mejor = d;
        dm = dist;
      }
    }
    return mejor;
  }

  /** Todos los puntos sueltos a menos de `RADIO_CLIC` px (edificios, loteos: varias transacciones en un punto). */
  private puntosCercanos(lp: L.Point): PuntoTesela[] {
    const out: { p: PuntoTesela; d: number }[] = [];
    for (const d of this.dibujados) {
      const p = d.grupo.refs[0]?.punto;
      if (d.n !== 1 || !p) continue;
      const dist = Math.hypot(d.lx - lp.x, d.ly - lp.y);
      if (dist <= RADIO_CLIC + d.r) out.push({ p, d: dist });
    }
    return out.sort((a, b) => a.d - b.d).map((x) => x.p);
  }

  private aPunto(p: PuntoTesela): PuntoConOrigen {
    const ll = L.CRS.EPSG3857.pointToLatLng(L.point(p.X * 256, p.Y * 256), 0);
    return { ...propsAPunto(p.props, ll.lat, ll.lng), origen: propsAOrigen(p.props) };
  }

  private abrirFichas(puntos: PuntoTesela[]) {
    const map = this._map;
    if (!map || puntos.length === 0) return;
    const fichas = puntos
      .map((p) => this.aPunto(p))
      .sort((a, b) => (b.fechaEscritura ?? b.fechaInscripcion ?? '').localeCompare(a.fechaEscritura ?? a.fechaInscripcion ?? ''));
    const popup = L.popup({ maxWidth: 320 }).setLatLng(L.latLng(fichas[0].lat, fichas[0].lng));
    popup.setContent(fichas.length === 1 ? fichaConComplemento(fichas[0], popup) : listaApilados(fichas, popup));
    popup.openOn(map);
  }

  private textoTooltip(d: Dibujado, lp: L.Point): string | null {
    if (this.modo === 'muestra') return null;
    if (this.modo === 'sueltos') return textoConteo(this.puntosCercanos(lp).length || 1);
    const base = textoConteo(d.n);
    const enGrupos = d.grupo.refs.some((r) => r.grupo);
    if (!enGrupos || this.inexactos.length === 0) return base;
    return `${base} (sin el filtro de ${unirNombres(this.inexactos)})`;
  }

  private alClic = (e: L.LeafletMouseEvent) => {
    const map = this._map;
    if (!map || this.animando) return;
    const d = this.cercano(e.layerPoint);
    if (!d) return;
    marcarClicConsumido(e.originalEvent);
    if (this.modo !== 'grupos') return this.abrirFichas(this.puntosCercanos(e.layerPoint));
    const g = d.grupo;
    const puntos = g.refs.flatMap((r) => (r.punto ? [r.punto] : []));
    const soloPuntos = puntos.length === g.refs.length;
    if (soloPuntos && g.n === 1) return this.abrirFichas(puntos);
    // Todas en la misma coordenada (un edificio): acercar no las separa, se listan.
    const spanSueltos = Math.max(g.maxX - g.minX, g.maxY - g.minY) * 256 * 2 ** ZOOM_SUELTOS;
    if (soloPuntos && spanSueltos < 2) return this.abrirFichas(puntos);
    const crs = L.CRS.EPSG3857;
    const bounds = L.latLngBounds(
      crs.pointToLatLng(L.point(g.minX * 256, g.minY * 256), 0),
      crs.pointToLatLng(L.point(g.maxX * 256, g.maxY * 256), 0),
    );
    const tope = map.getZoom() < ZOOM_PUNTOS ? ZOOM_PUNTOS : ZOOM_SUELTOS;
    let destino = Math.min(map.getBoundsZoom(bounds, false, L.point(96, 96)), tope);
    if (destino <= map.getZoom()) destino = Math.min(Math.round(map.getZoom()) + 2, Math.max(tope, map.getZoom() + 1));
    map.setView(bounds.getCenter(), destino);
  };

  private alMover = (e: L.LeafletMouseEvent) => {
    if (this.rafMover) return;
    this.rafMover = requestAnimationFrame(() => {
      this.rafMover = 0;
      const map = this._map;
      if (!map) return;
      const d = this.animando ? null : this.cercano(e.layerPoint);
      const el = map.getContainer();
      if (d && !this.cursorPropio) {
        el.style.cursor = 'pointer';
        this.cursorPropio = true;
      } else if (!d && this.cursorPropio) {
        el.style.cursor = '';
        this.cursorPropio = false;
      }
      const texto = d ? this.textoTooltip(d, e.layerPoint) : null;
      if (!d || !texto) {
        this.tooltip.close();
        return;
      }
      this.tooltip.options.offset = L.point(0, -d.r - 2);
      this.tooltip.setContent(texto);
      this.tooltip.setLatLng(map.layerPointToLatLng(L.point(d.lx, d.ly)));
      if (!this.tooltip.isOpen()) this.tooltip.openOn(map);
    });
  };

  private alSalir = () => {
    this.tooltip.close();
    if (this.cursorPropio && this._map) this._map.getContainer().style.cursor = '';
    this.cursorPropio = false;
  };

  /** Mismo cálculo que `L.Renderer#_updateTransform`: el canvas acompaña el zoom animado o el pellizco. */
  private transformar(center: L.LatLng, zoom: number) {
    const map = this._map;
    if (!map || !this.canvas || !this.centro) return;
    const scale = map.getZoomScale(zoom, this.zoomDibujo);
    const viewHalf = map.getSize().multiplyBy(0.5).add(L.point(PAD, PAD));
    const centroActual = map.project(this.centro, zoom);
    const origen = (map as unknown as { _getNewPixelOrigin(c: L.LatLng, z: number): L.Point })._getNewPixelOrigin(center, zoom);
    L.DomUtil.setTransform(this.canvas, viewHalf.multiplyBy(-scale).add(centroActual).subtract(origen), scale);
  }

  private alZoomAnim = (e: L.ZoomAnimEvent) => this.transformar(e.center, e.zoom);
  private alZoom = () => {
    const map = this._map;
    if (map && !(map as unknown as { _animatingZoom?: boolean })._animatingZoom) this.transformar(map.getCenter(), map.getZoom());
  };
  private alZoomStart = () => {
    this.animando = true;
    this.tooltip.close();
  };
  private alMoveEnd = () => {
    this.animando = false;
    this.programar();
  };

  onAdd(map: L.Map): this {
    const canvas = L.DomUtil.create('canvas', 'leaflet-zoom-animated sig-transacciones') as HTMLCanvasElement;
    // Los eventos los escucha el mapa: el canvas no debe tapar el canvas vectorial (KML, polígonos clicables).
    canvas.style.pointerEvents = 'none';
    this.canvas = canvas;
    this.getPane()?.appendChild(canvas);
    map.on('moveend', this.alMoveEnd);
    map.on('zoomstart', this.alZoomStart);
    map.on('zoom', this.alZoom);
    map.on('zoomanim', this.alZoomAnim as L.LeafletEventHandlerFn);
    map.on('preclick', this.alClic);
    map.on('mousemove', this.alMover);
    map.on('mouseout', this.alSalir);
    this.dibujar();
    return this;
  }

  onRemove(map: L.Map): this {
    map.off('moveend', this.alMoveEnd);
    map.off('zoomstart', this.alZoomStart);
    map.off('zoom', this.alZoom);
    map.off('zoomanim', this.alZoomAnim as L.LeafletEventHandlerFn);
    map.off('preclick', this.alClic);
    map.off('mousemove', this.alMover);
    map.off('mouseout', this.alSalir);
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.rafMover) cancelAnimationFrame(this.rafMover);
    this.raf = 0;
    this.rafMover = 0;
    this.alSalir();
    this.canvas?.remove();
    this.canvas = null;
    this.dibujados = [];
    this.setAviso(null);
    return this;
  }
}

function fechaCorta(p: MapPoint): string {
  const f = p.fechaEscritura ?? p.fechaInscripcion;
  return f ? `${f.slice(8, 10)}-${f.slice(5, 7)}-${f.slice(0, 4)}` : 's/f';
}

function montoCorto(p: MapPoint): string {
  if (p.montoUf != null) return `UF ${Math.round(p.montoUf).toLocaleString('es-CL')}`;
  if (p.monto != null) return `$${Math.round(p.monto).toLocaleString('es-CL')}`;
  return 'sin monto';
}

/**
 * Ficha de un punto y, si hace falta, su complemento desde `/api/transaccion`:
 * la nota de una corrección y los ROL secundarios de una venta del SII con
 * varios ROL. Se pide solo para esos casos, al abrir la ficha.
 */
function fichaConComplemento(p: PuntoConOrigen, popup: L.Popup): HTMLElement {
  const div = document.createElement('div');
  div.innerHTML = buildPopup(p); // buildPopup escapa cada valor
  const o = p.origen;
  if (!o?.id || !(o.corregida || o.fuente === 'sii')) return div;
  fetch(`/api/transaccion?id=${encodeURIComponent(o.id)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((f: { nota: string | null; secundarios: { rol: string; superficieTerreno: number | null }[] } | null) => {
      if (!f) return;
      const extra = document.createElement('div');
      extra.style.cssText = 'margin-top:.35rem;opacity:.85';
      if (f.secundarios.length > 0) {
        const t = document.createElement('div');
        t.textContent = `Venta conjunta con ${f.secundarios.length} ROL más: ${f.secundarios.map((x) => x.rol).join(', ')}`;
        extra.append(t);
      }
      if (f.nota) {
        const t = document.createElement('div');
        t.style.fontStyle = 'italic';
        t.textContent = f.nota;
        extra.append(t);
      }
      if (extra.childElementCount > 0) {
        div.append(extra);
        popup.update();
      }
    })
    .catch(() => {});
  return div;
}

/** Lista paginada de transacciones en el mismo punto; al elegir una se ve su ficha con «volver». */
function listaApilados(puntos: PuntoConOrigen[], popup: L.Popup): HTMLElement {
  const raiz = document.createElement('div');
  raiz.style.cssText = 'font-size:0.8rem;line-height:1.45;min-width:230px';
  let pagina = 0;
  const paginas = Math.ceil(puntos.length / POR_PAGINA);

  const boton = (texto: string, accion: () => void, deshabilitado = false) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = texto;
    b.disabled = deshabilitado;
    b.style.cssText = 'border:1px solid #ccc;border-radius:4px;padding:0 .45rem;background:#fff;cursor:pointer';
    L.DomEvent.on(b, 'click', (ev) => {
      L.DomEvent.stop(ev);
      accion();
    });
    return b;
  };

  const verLista = () => {
    raiz.replaceChildren();
    const titulo = document.createElement('div');
    titulo.style.cssText = 'font-weight:600;font-size:0.92rem;margin-bottom:.35rem';
    titulo.textContent = `${puntos.length} transacciones en este punto`;
    raiz.append(titulo);
    const ul = document.createElement('ul');
    ul.style.cssText = 'list-style:none;margin:0;padding:0';
    for (const p of puntos.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA)) {
      const li = document.createElement('li');
      li.style.cssText = 'padding:.2rem 0;border-top:1px solid #eee;cursor:pointer';
      li.textContent = `${fechaCorta(p)} · ${montoCorto(p)}${p.destino ? ` · ${p.destino}` : ''}${p.rol ? ` · ROL ${p.rol}` : ''}`;
      L.DomEvent.on(li, 'click', (ev) => {
        L.DomEvent.stop(ev);
        verFicha(p);
      });
      ul.append(li);
    }
    raiz.append(ul);
    if (paginas > 1) {
      const nav = document.createElement('div');
      nav.style.cssText = 'display:flex;gap:.4rem;align-items:center;margin-top:.35rem';
      const info = document.createElement('span');
      info.textContent = `${pagina + 1} / ${paginas}`;
      nav.append(
        boton('‹', () => { pagina -= 1; verLista(); }, pagina === 0),
        info,
        boton('›', () => { pagina += 1; verLista(); }, pagina >= paginas - 1),
      );
      raiz.append(nav);
    }
    popup.update();
  };

  const verFicha = (p: PuntoConOrigen) => {
    raiz.replaceChildren();
    raiz.append(boton('← volver', verLista));
    const ficha = document.createElement('div');
    ficha.style.marginTop = '.35rem';
    ficha.append(fichaConComplemento(p, popup));
    raiz.append(ficha);
    popup.update();
  };

  verLista();
  return raiz;
}
