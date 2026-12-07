import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchFullExport, fetchSnapshotPoints, parseManifest } from '@/lib/points-snapshot';

const manifest = {
  version: 1,
  token: '2.1794227445678',
  count: 2,
  file: 'points-2.1794227445678.json.gz',
  bytes: 40,
  generatedAt: '2026-11-14T07:45:00Z',
};

afterEach(() => vi.unstubAllGlobals());

describe('parseManifest', () => {
  it('acepta un manifiesto válido', () => {
    expect(parseManifest(manifest)).toEqual(manifest);
  });

  it('rechaza un archivo que no lleva el token o sale de la carpeta', () => {
    expect(parseManifest({ ...manifest, file: 'points-9.9.json.gz' })).toBeNull();
    expect(parseManifest({ ...manifest, file: '../points-2.1794227445678.json.gz' })).toBeNull();
    expect(parseManifest({ ...manifest, file: 'https://otro.sitio/points-2.1794227445678.json.gz' })).toBeNull();
  });

  it('rechaza versión, conteo o forma desconocidos', () => {
    expect(parseManifest({ ...manifest, version: 2 })).toBeNull();
    expect(parseManifest({ ...manifest, count: 0 })).toBeNull();
    expect(parseManifest(null)).toBeNull();
    expect(parseManifest('x')).toBeNull();
  });

  it('acepta las descargas completas solo si llevan el mismo token', () => {
    const csv = 'referenciales-2.1794227445678.csv.gz';
    const geojson = 'referenciales-2.1794227445678.geojson.gz';
    expect(parseManifest({ ...manifest, csv, geojson })).toEqual({ ...manifest, csv, geojson });
    // Un nombre ajeno se descarta sin invalidar el manifiesto (el mapa sigue).
    const raro = parseManifest({
      ...manifest,
      csv: 'referenciales-9.9.csv.gz',
      geojson: '../referenciales-2.1794227445678.geojson.gz',
    });
    expect(raro).toEqual(manifest);
  });
});

describe('fetchFullExport', () => {
  const base = 'https://datos.ejemplo/sig';

  it('devuelve las URL de las descargas publicadas', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      ...manifest,
      csv: 'referenciales-2.1794227445678.csv.gz',
    }))));
    expect(await fetchFullExport(base)).toEqual({
      csv: `${base}/referenciales-2.1794227445678.csv.gz`,
      geojson: null,
      count: 2,
      generatedAt: manifest.generatedAt,
    });
  });

  it('null si el manifiesto no nombra descargas o falla', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(manifest))));
    expect(await fetchFullExport(base)).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('no', { status: 404 })));
    expect(await fetchFullExport(base)).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('red'); }));
    expect(await fetchFullExport(base)).toBeNull();
  });
});

describe('fetchSnapshotPoints', () => {
  const puntos = [{ lat: -39.8, lng: -72.3 }, { lat: -40.1, lng: -73.2 }];

  function stub(body: unknown) {
    const f = vi.fn(async (url: string) =>
      new Response(JSON.stringify(url.endsWith('manifest.json') ? manifest : body)),
    );
    vi.stubGlobal('fetch', f);
    return f;
  }

  it('lee el manifiesto y luego el archivo vigente', async () => {
    const f = stub(puntos);
    const { points } = await fetchSnapshotPoints('https://datos.ejemplo/sig', new AbortController().signal, () => {});
    expect(points).toEqual(puntos);
    expect(f.mock.calls.map((c) => c[0])).toEqual([
      'https://datos.ejemplo/sig/manifest.json',
      'https://datos.ejemplo/sig/points-2.1794227445678.json.gz',
    ]);
  });

  it('lanza si el archivo no calza con el conteo del manifiesto', async () => {
    stub(puntos.slice(0, 1));
    await expect(
      fetchSnapshotPoints('https://datos.ejemplo/sig', new AbortController().signal, () => {}),
    ).rejects.toThrow(/no calza/);
  });
});

describe('contrato del archivo de puntos', () => {
  // db/exportar-puntos.sql publica el mismo conjunto que /api/points: si una
  // columna cambia en un lado y no en el otro, el mapa recibe datos distintos
  // según la fuente. Este test lo detecta en CI.
  it('el SQL de exportación, /api/points y MapPoint tienen las mismas columnas', async () => {
    const { readFileSync } = await import('node:fs');
    const leer = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

    const sql = leer('db/exportar-puntos.sql');
    const delSql = [...sql.matchAll(/^\s*'(\w+)',/gm)].map((m) => m[1]);

    const ruta = leer('src/app/api/points/route.ts');
    const mapeo = ruta.slice(ruta.indexOf('.map((r) => ({'), ruta.indexOf('}));'));
    const deRuta = [...mapeo.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);

    const tipos = leer('src/lib/types.ts');
    const iface = tipos.slice(tipos.indexOf('export interface MapPoint'));
    const cuerpo = iface.slice(0, iface.indexOf('\n}'));
    const deTipo = [...cuerpo.matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]);

    expect(delSql.length).toBe(15);
    expect(delSql).toEqual(deRuta);
    expect([...delSql].sort()).toEqual([...deTipo].sort());
    // Sin comentarios: el encabezado del SQL nombra estas columnas para prohibirlas.
    const codigo = sql.replace(/--.*$/gm, '');
    expect(codigo).toMatch(/\bconservador\b/); // el patrón de palabra funciona
    for (const pii of ['comprador', 'vendedor', 'rut', 'userId', 'user_id', 'observaciones']) {
      expect(codigo).not.toMatch(new RegExp(String.raw`\b${pii}\b`, 'i'));
    }
  });

  // /api/export entrega los mismos 15 campos y nombres que /api/points: antes
  // omitía montoUf, fojas, numero y conservador, y escribía `fechaescritura`.
  it('/api/export tiene las mismas columnas que MapPoint y ninguna PII', async () => {
    const { readFileSync } = await import('node:fs');
    const leer = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

    const ruta = leer('src/app/api/export/route.ts');
    const arr = ruta.slice(ruta.indexOf('const COLUMNS = ['), ruta.indexOf('] as const'));
    const deExport = [...arr.matchAll(/'(\w+)'/g)].map((m) => m[1]);

    const tipos = leer('src/lib/types.ts');
    const iface = tipos.slice(tipos.indexOf('export interface MapPoint'));
    const cuerpo = iface.slice(0, iface.indexOf('\n}'));
    const deTipo = [...cuerpo.matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]);

    expect(deExport.length).toBe(15);
    expect(deExport).toEqual(deTipo);
    const codigo = ruta.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    for (const pii of ['comprador', 'vendedor', 'rut', 'userId', 'user_id', 'observaciones']) {
      expect(codigo).not.toMatch(new RegExp(String.raw`\b${pii}\b`, 'i'));
    }
  });

  // Las descargas completas (hallazgo 9) salen de dos SQL aparte: deben dar los
  // mismos campos, nombres y orden que /api/export, y ninguna PII.
  it('los SQL de descarga completa calzan con /api/export', async () => {
    const { readFileSync } = await import('node:fs');
    // Normaliza CRLF: con core.autocrlf (Windows) el corte de abajo no calzaba.
    const leer = (p: string) =>
      readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

    const ruta = leer('src/app/api/export/route.ts');
    const arr = ruta.slice(ruta.indexOf('const COLUMNS = ['), ruta.indexOf('] as const'));
    const columnas = [...arr.matchAll(/'(\w+)'/g)].map((m) => m[1]);

    const csv = leer('db/exportar-csv.sql');
    const deCsv = [...csv.matchAll(/\bAS "(\w+)"/g)].map((m) => m[1]);
    expect(deCsv).toEqual(columnas);
    expect(csv).toMatch(/FORMAT csv, HEADER true, DELIMITER ';'/);

    const geojson = leer('db/exportar-geojson.sql');
    const inicioProps = "'properties', json_build_object(";
    const props = geojson.slice(geojson.indexOf(inicioProps) + inicioProps.length);
    const deGeojson = [...props.matchAll(/^\s*'(\w+)',/gm)].map((m) => m[1]);
    // lat y lng van en la geometría; el resto, en el mismo orden, en properties.
    expect(deGeojson).toEqual(columnas.filter((c) => c !== 'lat' && c !== 'lng'));
    const inicioMapeo = 'properties: {';
    const mapeo = ruta.slice(ruta.indexOf(inicioMapeo) + inicioMapeo.length, ruta.indexOf('},\n      }));'));
    const deRuta = [...mapeo.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
    expect(deGeojson).toEqual(deRuta);

    // El GeoJSON publicado lleva la misma fórmula de fuente que /api/export.
    const { FUENTE_TRANSACCIONES } = await import('@/lib/fuente-datos');
    expect(geojson).toContain(`'fuente', '${FUENTE_TRANSACCIONES}'`);
    expect(ruta).toMatch(/fuente: FUENTE_TRANSACCIONES/);

    for (const sql of [csv, geojson]) {
      const codigo = sql.replace(/--.*$/gm, '');
      for (const pii of ['comprador', 'vendedor', 'rut', 'userId', 'user_id', 'observaciones']) {
        expect(codigo).not.toMatch(new RegExp(String.raw`\b${pii}\b`, 'i'));
      }
    }
  });
});
