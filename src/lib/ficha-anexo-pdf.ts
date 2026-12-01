/**
 * Dibuja el anexo de la ficha del predio (`ficha-anexo.ts`) en un PDF A4, en el
 * navegador: ni el polígono ni el PDF salen del dispositivo. jsPDF y autotable
 * se cargan recién al generar, para no pesar en la carga del mapa.
 *
 * Se usa Helvetica (una de las fuentes estándar del PDF, codificación WinAnsi):
 * tildes, ñ, ², °, «» y guiones largos funcionan sin incrustar fuentes. Todo
 * texto pasa por `aWinAnsi`, porque un carácter fuera de la tabla sale como
 * basura y arrastra el espaciado de la línea completa.
 */

import type { jsPDF } from 'jspdf';
import type { Anexo, TablaAnexo } from '@/lib/ficha-anexo';

export interface MapaAnexo {
  /** JPEG como data URL. */
  dataUrl: string;
  ancho: number;
  alto: number;
}

export const SIN_MAPA = 'Mapa no disponible: la captura falló o tardó demasiado.';

const MARGEN = 15;
const MAPA_ALTO_MAX = 125;
const VERDE: [number, number, number] = [48, 114, 83];

/** Los caracteres de WinAnsi que están fuera de Latin-1 (bloque 0x80–0x9F). */
const EXTRAS_WINANSI = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const EQUIVALENTES: Record<string, string> = {
  '≥': '>=',
  '≤': '<=',
  '−': '-',
  '‐': '-',
  '‑': '-',
  '′': "'",
  '″': '"',
  '→': '->',
  '≈': '~',
};

const codificable = (c: string) => {
  const n = c.codePointAt(0) as number;
  return n === 10 || (n >= 32 && n <= 126) || (n >= 160 && n <= 255) || EXTRAS_WINANSI.has(c);
};

/** Reemplaza o quita lo que la fuente del PDF no puede representar. */
export function aWinAnsi(texto: string): string {
  let salida = '';
  for (const c of texto.normalize('NFC')) {
    if (codificable(c)) salida += c;
    else if (EQUIVALENTES[c]) salida += EQUIVALENTES[c];
    else if (/\s/.test(c)) salida += ' ';
    // Letras con diacríticos fuera de la tabla (ō, ć…): queda la letra base.
    else salida += [...c.normalize('NFKD')].filter(codificable).join('');
  }
  return salida;
}

const limpiar = (filas: string[][]) => filas.map((f) => f.map(aWinAnsi));

/** Captura del mapa como JPEG: una fracción del peso del PNG. El fondo blanco
 *  evita que lo transparente (mapa «sin fondo») salga negro. */
export function canvasAJpeg(origen: HTMLCanvasElement): MapaAnexo | null {
  const canvas = document.createElement('canvas');
  canvas.width = origen.width;
  canvas.height = origen.height;
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width === 0 || canvas.height === 0) return null;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(origen, 0, 0);
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.85), ancho: canvas.width, alto: canvas.height };
}

export async function anexoAPdf(anexo: Anexo, mapa: MapaAnexo | null): Promise<jsPDF> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  doc.setProperties({ title: aWinAnsi(anexo.titulo), creator: 'sig.gabrielpantoja.cl' });

  const ancho = () => doc.internal.pageSize.getWidth();
  const alto = () => doc.internal.pageSize.getHeight();
  const finTabla = () => (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const margenes = { top: MARGEN, right: MARGEN, bottom: MARGEN, left: MARGEN };
  let y = MARGEN;

  const paginaNueva = (orientacion: 'portrait' | 'landscape') => {
    doc.addPage('a4', orientacion);
    y = MARGEN;
  };

  /** Párrafo partido al ancho útil; salta de página si no cabe. */
  const parrafo = (texto: string, tamano: number, estilo: 'normal' | 'bold' = 'normal', gris = 0) => {
    doc.setFont('helvetica', estilo);
    doc.setFontSize(tamano);
    doc.setTextColor(gris);
    const alturaLinea = tamano * 0.45;
    for (const linea of doc.splitTextToSize(aWinAnsi(texto), ancho() - 2 * MARGEN) as string[]) {
      if (y + alturaLinea > alto() - MARGEN) paginaNueva('portrait');
      y += alturaLinea;
      doc.text(linea, MARGEN, y);
    }
    y += 1.5;
  };

  const tabla = (t: TablaAnexo, tamano: number) => {
    // Título, nota y al menos el encabezado juntos.
    if (y > alto() - MARGEN - 30) paginaNueva('portrait');
    parrafo(t.titulo, 12, 'bold');
    if (t.nota) parrafo(t.nota, 8.5, 'normal', 90);
    if (t.filas.length === 0) {
      y += 3;
      return;
    }
    autoTable(doc, {
      startY: y,
      margin: margenes,
      head: limpiar([t.columnas]),
      body: limpiar(t.filas),
      theme: 'striped',
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      styles: { font: 'helvetica', fontSize: tamano, cellPadding: 1, overflow: 'linebreak', textColor: 20 },
      headStyles: { fillColor: VERDE, textColor: 255 },
      didParseCell: (celda) => {
        if (t.numericas.includes(celda.column.index)) celda.cell.styles.halign = 'right';
      },
    });
    y = finTabla() + 7;
  };

  // Página 1: encabezado, mapa y resumen.
  parrafo(anexo.titulo, 18, 'bold');
  for (const linea of anexo.encabezado) parrafo(linea, 9, 'normal', 90);
  y += 2;
  if (mapa) {
    const escala = Math.min((ancho() - 2 * MARGEN) / mapa.ancho, MAPA_ALTO_MAX / mapa.alto);
    const w = mapa.ancho * escala;
    const h = mapa.alto * escala;
    const x = (ancho() - w) / 2;
    doc.addImage(mapa.dataUrl, 'JPEG', x, y, w, h);
    doc.setDrawColor(150);
    doc.rect(x, y, w, h);
    y += h + 5;
  } else {
    parrafo(SIN_MAPA, 10, 'normal', 90);
    y += 3;
  }
  autoTable(doc, {
    startY: y,
    margin: margenes,
    body: limpiar(anexo.resumen),
    theme: 'plain',
    rowPageBreak: 'avoid',
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.2, overflow: 'linebreak', textColor: 20 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 45 } },
    didDrawCell: (celda) => {
      doc.setDrawColor(215);
      doc.line(celda.cell.x, celda.cell.y, celda.cell.x + celda.cell.width, celda.cell.y);
    },
  });

  // Página 2: pendientes y estadísticas por destino.
  paginaNueva('portrait');
  tabla(anexo.pendientes, 8.5);
  tabla(anexo.porDestino, 7.5);

  // Detalle de comparables, apaisado. Sin filas, solo su explicación en la
  // página anterior.
  if (anexo.detalle.filas.length > 0) paginaNueva('landscape');
  tabla(anexo.detalle, 6.5);

  // Fuentes y avisos.
  paginaNueva('portrait');
  parrafo('Fuentes', 12, 'bold');
  for (const f of anexo.fuentes) parrafo(f, 9);
  y += 4;
  parrafo('Avisos', 12, 'bold');
  for (const a of anexo.avisos) parrafo(a, 9);

  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110);
    doc.text(aWinAnsi(`${anexo.pie} · Página ${i} de ${total}`), ancho() / 2, alto() - 7, { align: 'center' });
  }
  return doc;
}
