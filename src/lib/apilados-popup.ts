import L from 'leaflet';
import {
  fechaCorta,
  filtrarApilados,
  montoCorto,
  nombreDestino,
  opcionesApilados,
  ordenarPorFecha,
  POR_PAGINA,
  tituloApilados,
  type FiltroApilados,
  type Opcion,
} from '@/lib/apilados';
import { buildPopup } from '@/lib/map-popups';
import type { PuntoConOrigen } from '@/lib/transacciones-manifest';

/**
 * Ficha de un punto y, si hace falta, su complemento desde `/api/transaccion`:
 * la nota de una corrección y los ROL secundarios de una venta del SII con
 * varios ROL. Se pide solo para esos casos, al abrir la ficha.
 */
export function fichaConComplemento(p: PuntoConOrigen, popup: L.Popup): HTMLElement {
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

/**
 * Lista paginada de las transacciones de un mismo punto, con filtros por
 * destino y año si no caben en una página; al elegir una se ve su ficha con
 * «volver», que conserva filtros y página. Solo se crean los elementos de la
 * página visible: con cientos de ventas el costo es el mismo.
 */
export function listaApilados(sinOrden: PuntoConOrigen[], popup: L.Popup): HTMLElement {
  const puntos = ordenarPorFecha(sinOrden);
  const raiz = document.createElement('div');
  raiz.style.cssText = 'font-size:0.8rem;line-height:1.4;width:240px;max-width:100%';
  // Los toques dentro de la lista no llegan al mapa. Hace falta cortar también el
  // clic: el botón tocado sale del documento al redibujar y Leaflet, que busca
  // sus ancestros, lo tomaba por un clic en el mapa y cerraba el popup.
  L.DomEvent.disableClickPropagation(raiz);
  raiz.addEventListener('click', (e) => e.stopPropagation());
  let pagina = 0;
  const filtro: FiltroApilados = { destino: null, anio: null };

  const boton = (texto: string, etiqueta: string, accion: () => void, deshabilitado = false) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = texto;
    b.setAttribute('aria-label', etiqueta);
    b.disabled = deshabilitado;
    b.style.cssText = `min-width:36px;min-height:36px;border:1px solid #ccc;border-radius:4px;padding:0 .5rem;background:#fff;cursor:pointer;opacity:${deshabilitado ? 0.4 : 1}`;
    b.addEventListener('click', accion);
    return b;
  };

  const selector = (clave: keyof FiltroApilados, etiqueta: string, todos: string, opciones: Opcion[]) => {
    const s = document.createElement('select');
    s.setAttribute('aria-label', etiqueta);
    s.style.cssText = 'flex:1;min-width:0;height:36px;border:1px solid #ccc;border-radius:4px;background:#fff;color:inherit;font-size:0.8rem';
    s.append(new Option(todos, ''));
    for (const o of opciones) s.append(new Option(`${o.texto} (${o.n.toLocaleString('es-CL')})`, o.valor));
    s.value = filtro[clave] ?? '';
    s.addEventListener('change', () => {
      filtro[clave] = s.value || null;
      pagina = 0;
      verLista();
      raiz.querySelector<HTMLSelectElement>(`select[aria-label="${etiqueta}"]`)?.focus();
    });
    return s;
  };

  const verLista = () => {
    const visibles = filtrarApilados(puntos, filtro);
    const paginas = Math.max(1, Math.ceil(visibles.length / POR_PAGINA));
    raiz.replaceChildren();
    const titulo = document.createElement('div');
    titulo.style.cssText = 'font-weight:600;font-size:0.92rem;margin-bottom:.35rem';
    titulo.textContent = tituloApilados(visibles, puntos.length);
    raiz.append(titulo);

    if (puntos.length > POR_PAGINA) {
      const { destinos, anios } = opcionesApilados(puntos, filtro);
      const filtros = document.createElement('div');
      filtros.style.cssText = 'display:flex;gap:.4rem;margin-bottom:.35rem';
      filtros.append(
        selector('destino', 'Filtrar por destino', 'Destino: todos', destinos),
        selector('anio', 'Filtrar por año', 'Año: todos', anios),
      );
      raiz.append(filtros);
    }

    const ul = document.createElement('ul');
    ul.style.cssText = 'list-style:none;margin:0;padding:0';
    for (const p of visibles.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA)) {
      const li = document.createElement('li');
      li.style.cssText = 'border-top:1px solid #eee';
      const b = document.createElement('button');
      b.type = 'button';
      b.style.cssText = 'display:block;width:100%;padding:.25rem 0;border:0;background:none;text-align:left;font:inherit;color:inherit;cursor:pointer';
      const principal = document.createElement('div');
      principal.textContent = `${fechaCorta(p)} · ${montoCorto(p)}`;
      const detalle = document.createElement('div');
      detalle.style.cssText = 'opacity:.6;font-size:.72rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      detalle.textContent = [nombreDestino(p.destino), p.rol ? `ROL ${p.rol}` : null].filter(Boolean).join(' · ');
      b.append(principal, detalle);
      b.addEventListener('click', () => verFicha(p));
      li.append(b);
      ul.append(li);
    }
    raiz.append(ul);

    if (paginas > 1) {
      const ir = (n: number) => () => { pagina = n; verLista(); };
      const nav = document.createElement('div');
      nav.style.cssText = 'display:flex;gap:.4rem;align-items:center;margin-top:.35rem';
      const info = document.createElement('span');
      info.textContent = `${pagina + 1} / ${paginas}`;
      nav.append(
        boton('‹', 'Página anterior', ir(pagina - 1), pagina === 0),
        info,
        boton('›', 'Página siguiente', ir(pagina + 1), pagina >= paginas - 1),
      );
      raiz.append(nav);
    }
    popup.update();
  };

  const verFicha = (p: PuntoConOrigen) => {
    raiz.replaceChildren();
    raiz.append(boton('← volver', 'Volver a la lista', verLista));
    const ficha = document.createElement('div');
    ficha.style.marginTop = '.35rem';
    ficha.append(fichaConComplemento(p, popup));
    raiz.append(ficha);
    popup.update();
  };

  verLista();
  return raiz;
}
