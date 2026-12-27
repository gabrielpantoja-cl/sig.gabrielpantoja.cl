import { describe, expect, it } from 'vitest';
import { fichaAAnexo } from '@/lib/ficha-anexo';
import { SIN_MAPA, aWinAnsi, anexoAPdf } from '@/lib/ficha-anexo-pdf';
import { comparableDePrueba, fichaDePrueba } from '../../test/ficha-fixture';

const opciones = { origen: 'Polígono dibujado', version: '9.9.9', generado: new Date(2026, 11, 1, 9, 5) };

/** El PDF va sin comprimir: sus textos se leen como Latin-1/WinAnsi. */
const contenido = (doc: { output: (tipo: 'arraybuffer') => ArrayBuffer }) =>
  Buffer.from(doc.output('arraybuffer')).toString('latin1');

describe('aWinAnsi', () => {
  it('conserva lo que la fuente del PDF representa', () => {
    const texto = 'Ñuble: 10 m² a 45°, «áreas» – rural — $1.000';
    expect(aWinAnsi(texto)).toBe(texto);
    expect(aWinAnsi('uno\ndos')).toBe('uno\ndos');
  });

  it('reemplaza o quita el resto', () => {
    expect(aWinAnsi('pendiente ≥ 30 % y ≤ 45 %')).toBe('pendiente >= 30 % y <= 45 %');
    expect(aWinAnsi('Tōhoku\t🌲')).toBe('Tohoku ');
    // Nombre de un KML en forma descompuesta (NFD).
    expect(aWinAnsi('Aysén'.normalize('NFD'))).toBe('Aysén');
  });
});

describe('anexoAPdf', () => {
  it('arma cuatro páginas con resumen, tablas, detalle y avisos', async () => {
    const doc = await anexoAPdf(fichaAAnexo(fichaDePrueba(), opciones), null);
    expect(doc.getNumberOfPages()).toBe(4);
    const pdf = contenido(doc);
    expect(pdf).toContain('Anexo: ficha del predio');
    expect(pdf).toContain('Página 4 de 4');
    expect(pdf).toContain('Copernicus WorldDEM-30');
    expect(pdf).toContain('Conservador');
    expect(pdf).toContain(SIN_MAPA);
    // Raya larga en WinAnsi (0x96/0x97) o texto llano, nunca UTF-16.
    expect(pdf).toContain('Lote ñandú');
  });

  it('repite el encabezado del detalle en cada página', async () => {
    const ficha = fichaDePrueba({
      comparables: {
        estado: 'ok',
        datos: {
          radioM: 5000,
          total: 100,
          porDestino: [],
          puntos: Array.from({ length: 100 }, (_, i) => comparableDePrueba({ distanciaM: i + 1 })),
        },
      },
    });
    const doc = await anexoAPdf(fichaAAnexo(ficha, opciones), null);
    const paginasDeDetalle = doc.getNumberOfPages() - 3;
    expect(paginasDeDetalle).toBeGreaterThan(1);
    expect(contenido(doc).split('(Inscripción)').length - 1).toBe(paginasDeDetalle);
  });

  it('sin comparables omite las páginas de detalle y conserva los avisos', async () => {
    const ficha = fichaDePrueba({ comparables: { estado: 'error' } });
    const doc = await anexoAPdf(fichaAAnexo(ficha, opciones), null);
    expect(doc.getNumberOfPages()).toBe(3);
    expect(contenido(doc)).toContain('No disponible al generar la ficha');
  });

  it('no escribe campos fuera de la lista permitida', async () => {
    const ficha = fichaDePrueba();
    if (ficha.comparables.estado !== 'ok') throw new Error('fixture');
    Object.assign(ficha.comparables.datos.puntos[0], { comprador: 'SECRETO', rut: 'SECRETO' });
    const pdf = contenido(await anexoAPdf(fichaAAnexo(ficha, opciones), null));
    expect(pdf).not.toMatch(/SECRETO|comprador|vendedor|observaciones/i);
  });
});
