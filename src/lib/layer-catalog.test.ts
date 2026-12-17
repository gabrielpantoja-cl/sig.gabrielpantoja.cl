import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAYER_CATALOG, countLayerMatches, groupMatches, layerSummary, layerThumbSrc, layerMatches, type CatalogLayerId } from '@/lib/layer-catalog';

const ids: CatalogLayerId[] = LAYER_CATALOG.flatMap((group) => group.layers.map((layer) => layer.id));

describe('layer catalogue', () => {
  it.each(ids)('%s has a thumbnail in public/', (id) => {
    const file = path.join(process.cwd(), 'public', layerThumbSrc(id));
    expect(existsSync(file), `${file} missing: node scripts/build-layer-thumbs.mjs ${id}`).toBe(true);
  });

  it.each(ids)('%s has a one-line summary', (id) => {
    const summary = layerSummary(id);
    expect(summary.length).toBeGreaterThan(0);
    // Más largo se trunca en la fila de 320 px.
    expect(summary.length).toBeLessThanOrEqual(34);
  });

  it('searches the summary too', () => {
    expect(layerMatches('points', 'compraventas')).toBe(true);
  });

  it('keeps the delivery-kind searches after the thematic regrouping', () => {
    expect(layerMatches('zonificacionPrc', 'remotas')).toBe(false); // «remota», singular in keywords
    expect(layerMatches('zonificacionPrc', 'remota')).toBe(true);
    expect(layerMatches('urbanLimit', 'estatica')).toBe(true);
    expect(layerMatches('urbanLimit', 'remota')).toBe(false);
  });

  it('groups the MINVU planning layers together', () => {
    const planning = LAYER_CATALOG.find((g) => g.id === 'planning');
    expect(planning?.layers.map((l) => l.id)).toEqual(['urbanLimit', 'zonificacionPrc', 'zonificacionPri']);
  });

  it('«Solo activas» filters rows, headers and the count with one predicate', () => {
    const active = new Set<CatalogLayerId>(['urbanLimit', 'zonificacionPrc']);
    expect(layerMatches('urbanLimit', '', active)).toBe(true);
    expect(layerMatches('comunas', '', active)).toBe(false);
    expect(groupMatches('planning', '', active)).toBe(true);
    expect(groupMatches('infra', '', active)).toBe(false);
    expect(countLayerMatches('', active)).toBe(2);
    expect(countLayerMatches('zonas', active)).toBe(1);
    expect(countLayerMatches('', null)).toBe(0);
  });
});
