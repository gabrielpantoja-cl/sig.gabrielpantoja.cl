import L from 'leaflet';
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { CBR_POINT_COLOR } from '@/lib/cbr-points';
import { buildPopup } from '@/lib/map-popups';
import type { PuntoFiltrable } from '@/lib/filtros-cliente';
import type { MapPoint } from '@/lib/types';
import {
  propsAOrigen,
  propsAPunto,
  teselaOrigen,
  TILES_BASE,
  type PropsTesela,
  type PuntoConOrigen,
  type TilesManifest,
} from '@/lib/transacciones-manifest';

export { fetchTilesManifest, parseTilesManifest, type TilesManifest } from '@/lib/transacciones-manifest';

const ZOOM_MIN_TESELAS = 4;
const RADIO_CLIC = 8;
const LRU_MAX = 300;
const POR_PAGINA = 8;

/**
 * Transacciones desde un PMTiles en R2: el mapa pide solo las teselas de la
 * zona y el zoom visibles, en vez de bajar el conjunto completo.
 *
 * - `tiles.json` dice cuál es el archivo vigente (lo escribe el publicador; el
 *   `.pmtiles` es inmutable y su nombre lleva el token).
 * - Capas del archivo: `baja` (z4–8) y `media` (z9–11) adelgazadas, `alta`
 *   (z12–14) con todos los puntos, también los que comparten coordenada.
 * - Sobre z14 no hay teselas: se lee la z14 que la contiene y se amplía en
 *   vector (no `maxNativeZoom`, que estiraría el canvas y agrandaría los
 *   círculos).
 * - Las teselas decodificadas quedan en un LRU, así el sobre-zoom y el
 *   redibujado al filtrar no vuelven a leer ni parsear PBF.
 * - El clic junta todos los puntos a menos de `RADIO_CLIC` px (de la tesela y
 *   sus vecinas): uno abre su ficha; varios (edificios, loteos) abren una lista.
 */

/** Punto decodificado: posición relativa en su tesela de origen (0..1) y atributos. */
interface PuntoTesela {
  u: number;
  v: number;
  id: string;
  props: PropsTesela;
  filtro: PuntoFiltrable;
}

/** Punto dibujado: posición en píxeles globales del zoom vigente. */
interface PuntoDibujado {
  gx: number;
  gy: number;
  pt: PuntoTesela;
}

function decodificar(data: ArrayBuffer): PuntoTesela[] {
  const tile = new VectorTile(new PbfReader(new Uint8Array(data)));
  const out: PuntoTesela[] = [];
  for (const nombre of Object.keys(tile.layers)) {
    const capa = tile.layers[nombre];
    for (let i = 0; i < capa.length; i++) {
      const f = capa.feature(i);
      const g = f.loadGeometry()[0]?.[0];
      if (!g) continue;
      const props = f.properties as PropsTesela;
      const s = (k: string) => (typeof props[k] === 'string' ? (props[k] as string) : null);
      const n = (k: string) => (typeof props[k] === 'number' ? (props[k] as number) : null);
      out.push({
        u: g.x / capa.extent,
        v: g.y / capa.extent,
        id: String(props.id ?? `${nombre}-${i}`),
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

export class TransaccionesLayer extends L.GridLayer {
  private archivo: PMTiles;
  private cache = new Map<string, Promise<PuntoTesela[]>>();
  private dibujados = new Map<string, PuntoDibujado[]>();
  private predicado: ((p: PuntoFiltrable) => boolean) | null = null;
  private cursorPropio = false;
  private rafMover = 0;

  constructor(manifest: TilesManifest, options?: L.GridLayerOptions) {
    super({ tileSize: 256, minZoom: ZOOM_MIN_TESELAS, ...options });
    this.archivo = new PMTiles(TILES_BASE + manifest.file);
    this.on('tileunload', (e: L.TileEvent) => {
      this.dibujados.delete(this.clave(e.coords));
    });
  }

  /** Cambia el filtro y redibuja desde el LRU (el llamador aplica el debounce). */
  setFiltro(pred: ((p: PuntoFiltrable) => boolean) | null) {
    this.predicado = pred;
    this.redraw();
  }

  private clave(c: { x: number; y: number; z: number }) {
    return `${c.z}/${c.x}/${c.y}`;
  }

  private leer(z: number, x: number, y: number): Promise<PuntoTesela[]> {
    const k = `${z}/${x}/${y}`;
    const hit = this.cache.get(k);
    if (hit) {
      this.cache.delete(k);
      this.cache.set(k, hit);
      return hit;
    }
    const p = this.archivo
      .getZxy(z, x, y)
      .then((r) => (r?.data ? decodificar(r.data) : []))
      .catch((err) => {
        this.cache.delete(k);
        throw err;
      });
    this.cache.set(k, p);
    while (this.cache.size > LRU_MAX) this.cache.delete(this.cache.keys().next().value as string);
    return p;
  }

  createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const size = this.getTileSize();
    const dpr = window.devicePixelRatio || 1;
    const canvas = L.DomUtil.create('canvas', 'leaflet-tile') as HTMLCanvasElement;
    canvas.width = size.x * dpr;
    canvas.height = size.y * dpr;
    canvas.style.width = `${size.x}px`;
    canvas.style.height = `${size.y}px`;
    const o = teselaOrigen(coords.z, coords.x, coords.y);
    this.leer(o.z, o.x, o.y).then(
      (puntos) => {
        const ctx = canvas.getContext('2d');
        if (!ctx) return done(undefined, canvas);
        ctx.scale(dpr, dpr);
        const radio = coords.z >= 12 ? 4 : coords.z >= 9 ? 3 : 2.5;
        const margen = RADIO_CLIC + radio;
        const dibujados: PuntoDibujado[] = [];
        ctx.fillStyle = CBR_POINT_COLOR;
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 1;
        for (const pt of puntos) {
          if (this.predicado && !this.predicado(pt.filtro)) continue;
          const lx = (pt.u * o.escala - o.ox) * size.x;
          const ly = (pt.v * o.escala - o.oy) * size.y;
          if (lx < -margen || ly < -margen || lx > size.x + margen || ly > size.y + margen) continue;
          ctx.beginPath();
          ctx.arc(lx, ly, radio, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          dibujados.push({ gx: coords.x * size.x + lx, gy: coords.y * size.y + ly, pt });
        }
        this.dibujados.set(this.clave(coords), dibujados);
        done(undefined, canvas);
      },
      (err) => done(err instanceof Error ? err : new Error(String(err)), canvas),
    );
    return canvas;
  }

  /** Puntos dibujados a menos de RADIO_CLIC px de un punto del mapa, sin repetir (las teselas vecinas comparten borde). */
  private cercanos(latlng: L.LatLng): { punto: PuntoConOrigen; d: number }[] {
    const map = this._map;
    if (!map) return [];
    const z = Math.round(map.getZoom());
    const size = this.getTileSize();
    const g = map.project(latlng, z);
    const tx = Math.floor(g.x / size.x);
    const ty = Math.floor(g.y / size.y);
    const vistos = new Map<string, { punto: PuntoConOrigen; d: number }>();
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const p of this.dibujados.get(`${z}/${tx + dx}/${ty + dy}`) ?? []) {
          const d = Math.hypot(p.gx - g.x, p.gy - g.y);
          if (d > RADIO_CLIC || vistos.has(p.pt.id)) continue;
          const ll = map.unproject([p.gx, p.gy], z);
          vistos.set(p.pt.id, {
            punto: { ...propsAPunto(p.pt.props, ll.lat, ll.lng), origen: propsAOrigen(p.pt.props) },
            d,
          });
        }
      }
    }
    return [...vistos.values()];
  }

  private alClic = (e: L.LeafletMouseEvent) => {
    const hits = this.cercanos(e.latlng);
    if (hits.length === 0 || !this._map) return;
    const puntos = hits
      .sort((a, b) => a.d - b.d)
      .map((h) => h.punto)
      .sort((a, b) => (b.fechaEscritura ?? b.fechaInscripcion ?? '').localeCompare(a.fechaEscritura ?? a.fechaInscripcion ?? ''));
    const ancla = L.latLng(puntos[0].lat, puntos[0].lng);
    const popup = L.popup({ maxWidth: 320 }).setLatLng(ancla);
    popup.setContent(puntos.length === 1 ? fichaConComplemento(puntos[0], popup) : listaApilados(puntos, popup));
    popup.openOn(this._map);
  };

  private alMover = (e: L.LeafletMouseEvent) => {
    if (this.rafMover) return;
    this.rafMover = requestAnimationFrame(() => {
      this.rafMover = 0;
      const map = this._map;
      if (!map) return;
      const sobre = this.cercanos(e.latlng).length > 0;
      const el = map.getContainer();
      if (sobre && !this.cursorPropio) {
        el.style.cursor = 'pointer';
        this.cursorPropio = true;
      } else if (!sobre && this.cursorPropio) {
        el.style.cursor = '';
        this.cursorPropio = false;
      }
    });
  };

  onAdd(map: L.Map): this {
    super.onAdd(map);
    map.on('click', this.alClic);
    map.on('mousemove', this.alMover);
    return this;
  }

  onRemove(map: L.Map): this {
    map.off('click', this.alClic);
    map.off('mousemove', this.alMover);
    if (this.rafMover) cancelAnimationFrame(this.rafMover);
    if (this.cursorPropio) map.getContainer().style.cursor = '';
    this.cursorPropio = false;
    this.dibujados.clear();
    super.onRemove(map);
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
