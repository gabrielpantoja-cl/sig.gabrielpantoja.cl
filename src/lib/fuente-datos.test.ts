import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  FUENTE_TRANSACCIONES,
  FUENTE_TRANSACCIONES_ASCII,
  LINK_TERMINOS,
} from '@/lib/fuente-datos';

const leer = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// La fórmula de origen es una sola: cada superficie que la muestra la importa
// o la copia literal. Si alguien la reescribe a mano en un lado, esto falla.
describe('atribución canónica', () => {
  it('la versión ASCII es la misma fórmula sin tildes y cabe en una cabecera', () => {
    expect(FUENTE_TRANSACCIONES_ASCII).toMatch(/^[\x20-\x7E]+$/);
    expect(FUENTE_TRANSACCIONES_ASCII).toBe(
      'Elaboracion propia a partir de registros publicos del Servicio de Impuestos Internos (SII) y de los Conservadores de Bienes Raices (CBR)',
    );
    // Fetch Headers rechaza valores fuera de ISO-8859-1; ASCII no tiene ese riesgo.
    expect(() => new Headers({ 'X-Attribution': FUENTE_TRANSACCIONES_ASCII, Link: LINK_TERMINOS })).not.toThrow();
  });

  it('/terminos y /privacidad usan la constante', () => {
    for (const p of ['src/app/terminos/page.tsx', 'src/app/privacidad/page.tsx']) {
      expect(leer(p)).toMatch(/\{FUENTE_TRANSACCIONES\}/);
    }
  });

  it('el OpenAPI, el GeoJSON publicado, LICENSE-DATA y el README copian la fórmula literal', () => {
    expect(leer('docs/openapi.yaml')).toContain(FUENTE_TRANSACCIONES);
    expect(leer('db/exportar-geojson.sql')).toContain(`'fuente', '${FUENTE_TRANSACCIONES}'`);
    expect(leer('README.md')).toContain(FUENTE_TRANSACCIONES);
    expect(leer('LICENSE-DATA.md').replace(/\s+/g, ' ')).toContain(FUENTE_TRANSACCIONES);
  });
});
