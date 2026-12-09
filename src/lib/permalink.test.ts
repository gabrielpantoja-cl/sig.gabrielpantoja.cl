import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FILTERS,
  DEFAULT_LAYERS,
  parsePermalink,
  parseView,
  serializePermalink,
  type PermalinkDefaults,
  type PermalinkState,
} from '@/lib/permalink';

const DEFAULTS: PermalinkDefaults = {
  basemap: 'neutro', bioclima: 'precipitation', relieve: 'sombreado', destino: 'H', minN: 2, unidad: 'uf',
};

const initial: PermalinkState = {
  view: null,
  layers: DEFAULT_LAYERS,
  basemap: 'neutro',
  bioclima: 'precipitation',
  relieve: 'sombreado',
  destino: 'H',
  minN: 2,
  unidad: 'uf',
  filters: DEFAULT_FILTERS,
};

describe('serializePermalink', () => {
  it('writes nothing for the default view, so a fresh SIG stays at "/"', () => {
    expect(serializePermalink(initial, DEFAULTS)).toBe('');
  });

  it('writes view, layers, basemap and filters with readable commas', () => {
    const qs = serializePermalink(
      {
        ...initial,
        view: { lat: -39.850671234, lng: -73.238741234, zoom: 15 },
        layers: ['humedales', 'puntos'],
        basemap: 'satelital',
        filters: { ...DEFAULT_FILTERS, comuna: 'Valdivia', anioMin: 2022 },
      },
      DEFAULTS,
    );
    expect(qs).toBe('v=-39.85067,-73.23874,15&capas=puntos,humedales&fondo=satelital&comuna=Valdivia&anio_min=2022');
  });

  it('writes the heat-map unit only with the heat map on and not the default', () => {
    expect(serializePermalink({ ...initial, unidad: 'clp' }, DEFAULTS)).toBe('');
    expect(serializePermalink({ ...initial, layers: ['puntos', 'mapa_calor'], unidad: 'clp' }, DEFAULTS))
      .toBe('capas=puntos,mapa_calor&unidad=clp');
    expect(parsePermalink('?unidad=usd', DEFAULTS).unidad).toBe('uf');
  });

  it('writes the monto range under the names of its unit', () => {
    const uf = { ...initial, filters: { ...DEFAULT_FILTERS, montoMin: '500', montoUnidad: 'uf' as const } };
    expect(serializePermalink(uf, DEFAULTS)).toBe('uf_min=500');
    const clp = { ...initial, filters: { ...DEFAULT_FILTERS, montoMax: '9000000', montoUnidad: 'clp' as const } };
    expect(serializePermalink(clp, DEFAULTS)).toBe('monto_max=9000000');
  });

  it('reads old pesos links as pesos and prefers UF when both come', () => {
    expect(parsePermalink('?monto_min=1000', DEFAULTS).filters)
      .toMatchObject({ montoMin: '1000', montoMax: '', montoUnidad: 'clp' });
    expect(parsePermalink('?monto_min=1000&uf_max=50', DEFAULTS).filters)
      .toMatchObject({ montoMin: '', montoMax: '50', montoUnidad: 'uf' });
    expect(parsePermalink('', DEFAULTS).filters.montoUnidad).toBe('uf');
  });

  it('keeps the destino filter apart from the heat-map destino', () => {
    const qs = serializePermalink({ ...initial, filters: { ...DEFAULT_FILTERS, destinos: ['W', 'A'] } }, DEFAULTS);
    expect(qs).toBe('destinos=A,W');
    const back = parsePermalink(`?${qs}`, DEFAULTS);
    expect(back.filters.destinos).toEqual(['A', 'W']);
    expect(back.destino).toBe(DEFAULTS.destino);
    expect(parsePermalink('?destinos=w,1', DEFAULTS).filters.destinos).toEqual([]);
  });

  it('rounds the centre to fewer decimals at regional zoom', () => {
    expect(serializePermalink({ ...initial, view: { lat: -39.851234, lng: -73.239876, zoom: 8 } }, DEFAULTS))
      .toBe('v=-39.851,-73.240,8');
  });

  it('records CBR points switched off as an explicit layer list', () => {
    expect(serializePermalink({ ...initial, layers: ['suelos'] }, DEFAULTS)).toBe('capas=suelos');
    expect(serializePermalink({ ...initial, layers: [] }, DEFAULTS)).toBe('capas=');
  });

  it('only writes heat-map and bioclima options when those layers are on', () => {
    const off = serializePermalink({ ...initial, destino: 'A', bioclima: 'temperature' }, DEFAULTS);
    expect(off).toBe('');
    const on = serializePermalink(
      { ...initial, layers: ['puntos', 'mapa_calor', 'bioclima'], destino: 'A', minN: 5, bioclima: 'temperature' },
      DEFAULTS,
    );
    expect(on).toBe('capas=puntos,mapa_calor,bioclima&bioclima=temperatura&destino=A&min_n=5');
  });

  it('writes the relief mode only when the layer is on and not the default', () => {
    expect(serializePermalink({ ...initial, relieve: 'pendiente' }, DEFAULTS)).toBe('');
    expect(serializePermalink({ ...initial, layers: ['relieve'], relieve: 'sombreado' }, DEFAULTS)).toBe('capas=relieve');
    expect(serializePermalink({ ...initial, layers: ['relieve'], relieve: 'exposicion' }, DEFAULTS))
      .toBe('capas=relieve&relieve=exposicion');
  });
});

describe('parsePermalink', () => {
  it('reads what serializePermalink wrote (round trip)', () => {
    const state: PermalinkState = {
      view: { lat: -39.85067, lng: -73.23874, zoom: 15 },
      layers: ['puntos', 'mapa_calor', 'humedales', 'relieve'],
      basemap: 'topografico',
      bioclima: 'precipitation',
      relieve: 'pendiente',
      destino: 'W',
      minN: 4,
      unidad: 'clp',
      filters: {
        ...DEFAULT_FILTERS,
        comuna: 'Río Bueno',
        anioMin: 2020,
        anioMax: 2024,
        fechaDesde: '2023-01-01',
        montoMin: '1000000',
        rol: '123-45',
      },
    };
    expect(parsePermalink(serializePermalink(state, DEFAULTS), DEFAULTS)).toEqual(state);
  });

  it('falls back to defaults with no query', () => {
    expect(parsePermalink('', DEFAULTS)).toEqual({ ...initial, basemap: null });
  });

  it('reads a year range and drops an inverted upper bound', () => {
    expect(parsePermalink('?anio_min=2016&anio_max=2016', DEFAULTS).filters)
      .toMatchObject({ anioMin: 2016, anioMax: 2016 });
    expect(parsePermalink('?anio_max=2020', DEFAULTS).filters).toMatchObject({ anioMin: null, anioMax: 2020 });
    expect(parsePermalink('?anio_min=2020&anio_max=2016', DEFAULTS).filters)
      .toMatchObject({ anioMin: 2020, anioMax: null });
  });

  it('ignores unknown layers and invalid values field by field', () => {
    const state = parsePermalink(
      '?capas=humedales,borrar_todo&fondo=google&destino=hh&min_n=999&anio_min=abc' +
        '&fecha_desde=2023-13&monto_min=1e9&sup_max=-5&bioclima=nieve',
      DEFAULTS,
    );
    expect(state.layers).toEqual(['humedales']);
    expect(state.basemap).toBeNull();
    expect(state.destino).toBe('H');
    expect(state.minN).toBe(2);
    expect(state.bioclima).toBe('precipitation');
    expect(state.filters).toEqual(DEFAULT_FILTERS);
  });

  it('treats a list of only unknown layers as a broken link, but `capas=` as all off', () => {
    expect(parsePermalink('?capas=<script>', DEFAULTS).layers).toEqual(DEFAULT_LAYERS);
    expect(parsePermalink('?capas=relieve&relieve=<script>', DEFAULTS).relieve).toBe('sombreado');
    expect(parsePermalink('?capas=', DEFAULTS).layers).toEqual([]);
  });

  it('drops over-long free text instead of passing it to the API', () => {
    expect(parsePermalink(`?predio=${'x'.repeat(200)}`, DEFAULTS).filters.predio).toBe('');
  });
});

describe('parseView', () => {
  it('accepts a sane centre and zoom', () => {
    expect(parseView('-39.85,-73.24,14.6')).toEqual({ lat: -39.85, lng: -73.24, zoom: 15 });
  });

  it('accepts the map maximum zoom, beyond the native z19 of the imagery', () => {
    expect(parseView('-38.74047,-72.60396,22')).toEqual({ lat: -38.74047, lng: -72.60396, zoom: 22 });
    expect(parseView('-38.74047,-72.60396,23')).toBeNull();
  });

  it('rejects malformed or out-of-range views', () => {
    expect(parseView('-39.85,-73.24')).toBeNull();
    expect(parseView('-95,-73,10')).toBeNull();
    expect(parseView('-39,-200,10')).toBeNull();
    expect(parseView('-39,-73,40')).toBeNull();
    expect(parseView('a,b,c')).toBeNull();
    expect(parseView(null)).toBeNull();
  });
});
