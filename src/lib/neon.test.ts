import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const neonQuery = vi.fn();
const unsafe = vi.fn();
const begin = vi.fn();
const fetchMock = vi.fn();
vi.mock('@neondatabase/serverless', async (original) => ({
  // Los conversores de tipos son los reales: son parte de lo que se prueba.
  types: (await original<typeof import('@neondatabase/serverless')>()).types,
  neon: () => ({ query: neonQuery }),
}));
const end = vi.fn(async () => {});
const crearCliente = vi.fn<(...args: unknown[]) => object>((_url, opciones) => ({
  unsafe,
  end,
  // Igual que el driver: con `max_pipeline: 0` rechaza BEGIN. Así se perdieron las marcas.
  begin: (opciones as { max_pipeline?: number }).max_pipeline === 0
    ? async () => { throw dbError('UNSAFE_TRANSACTION'); }
    : begin,
}));
vi.mock('postgres', () => ({ default: (...args: unknown[]) => crearCliente(...args) }));

const dbError = (code?: string) => Object.assign(new Error('boom'), code ? { code } : {});
const responde = (status: number, body: unknown) => async () => Response.json(body, { status });
/** Un servicio colgado: solo termina cuando vence el plazo. */
const colgada = (_url: string, init: RequestInit) =>
  new Promise((_, rechazar) => {
    init.signal!.addEventListener('abort', () => rechazar(init.signal!.reason));
  });

async function load() {
  // Módulo nuevo por test: las esperas son estado del módulo.
  vi.resetModules();
  return import('./neon');
}

const COPIA = [{ from: 'copia' }];
const LECTURA = [{ from: 'lectura' }];
const CUERPO = { fields: [{ name: 'from', dataTypeID: 25 }], rows: [['lectura']] };

beforeEach(() => {
  vi.useFakeTimers();
  // `AbortSignal.timeout` no usa los relojes simulados.
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const c = new AbortController();
    setTimeout(() => c.abort(new DOMException('timed out', 'TimeoutError')), ms);
    return c.signal;
  });
  neonQuery.mockReset().mockResolvedValue([{ from: 'neon' }]);
  unsafe.mockReset().mockResolvedValue(COPIA);
  begin.mockReset().mockResolvedValue(undefined);
  end.mockClear();
  crearCliente.mockClear();
  fetchMock.mockReset().mockImplementation(responde(200, CUERPO));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('NEON_DATABASE_URL', 'postgres://neon');
  vi.stubEnv('FALLBACK_DATABASE_URL', 'postgres://copia');
  vi.stubEnv('LECTURA_URL', '');
  vi.stubEnv('LECTURA_KEY', '');
  vi.stubEnv('VERCEL_ENV', 'preview');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('getSql sin LECTURA_URL: Neon y después la copia', () => {
  it.each(['42P01', '42501', '22P02', '57014', '3F000'])(
    'el error de consulta %s se devuelve y no cambia de base',
    async (code) => {
      const { getSql } = await load();
      neonQuery.mockRejectedValue(dbError(code));
      await expect(getSql().query('select 1')).rejects.toMatchObject({ code });
      await expect(getSql().query('select 1')).rejects.toMatchObject({ code });
      expect(neonQuery).toHaveBeenCalledTimes(2);
      expect(unsafe).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, '28P01', '53300', '57P01', '08006', 'XX000'])(
    'pasa a la copia si Neon no está disponible (código %s) y espera 5 min',
    async (code) => {
      const { getSql } = await load();
      neonQuery.mockRejectedValue(dbError(code));
      await expect(getSql().query('select 1')).resolves.toEqual(COPIA);
      await getSql().query('select 1');
      expect(neonQuery).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(5 * 60_000);
      await getSql().query('select 1');
      expect(neonQuery).toHaveBeenCalledTimes(2);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('sin base de lectura, la copia se guarda en la CDN como siempre', async () => {
    const { getSql, cacheDatos } = await load();
    neonQuery.mockRejectedValue(dbError());
    const sql = getSql();
    await expect(sql.query('select 1')).resolves.toEqual(COPIA);
    expect(cacheDatos(sql)).toContain('s-maxage=3600');
  });

  it('una URL sin clave se ignora', async () => {
    vi.stubEnv('LECTURA_URL', 'https://lectura.test/sql');
    const { getSql } = await load();
    await expect(getSql().query('select 1')).resolves.toEqual([{ from: 'neon' }]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('getSql con la base de lectura', () => {
  beforeEach(() => {
    vi.stubEnv('LECTURA_URL', 'https://lectura.test/sql');
    vi.stubEnv('LECTURA_KEY', 'clave');
  });

  it('cumple el contrato y no toca Neon ni la copia', async () => {
    const { getSql } = await load();
    await expect(getSql().query('select $1', ['a', 2])).resolves.toEqual(LECTURA);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://lectura.test/sql');
    expect(init).toMatchObject({ method: 'POST', redirect: 'error', cache: 'no-store' });
    expect(init.headers.Authorization).toBe('Bearer clave');
    expect(JSON.parse(init.body)).toEqual({ text: 'select $1', params: ['a', 2] });
    expect(neonQuery).not.toHaveBeenCalled();
    expect(unsafe).not.toHaveBeenCalled();
  });

  it.each<[string, () => Promise<Response>, number]>([
    ['401', responde(401, {}), 1],
    ['500', responde(500, {}), 1],
    ['400 por conexión perdida', responde(400, { code: '08006' }), 1],
    ['200 con otra forma', responde(200, { rows: [{ from: 'x' }] }), 1],
    ['502 con HTML', async () => new Response('<html>Bad Gateway</html>', { status: 502 }), 2],
    ['red', async () => { throw new TypeError('fetch failed'); }, 2],
  ])('%s: usa la copia y espera 1 min, sin pasar por Neon', async (_caso, respuesta, intentos) => {
    const { getSql } = await load();
    fetchMock.mockImplementation(respuesta);
    const primera = getSql().query('select 1');
    await vi.advanceTimersByTimeAsync(150);
    await expect(primera).resolves.toEqual(COPIA);
    expect(fetchMock).toHaveBeenCalledTimes(intentos);
    fetchMock.mockClear().mockImplementation(responde(200, CUERPO));
    vi.advanceTimersByTime(60_000 - 151);
    await getSql().query('select 1');
    expect(fetchMock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(151);
    await expect(getSql().query('select 1')).resolves.toEqual(LECTURA);
    expect(neonQuery).not.toHaveBeenCalled();
  });

  it('un corte aislado se reintenta y no pasa a la copia', async () => {
    const { getSql, cacheDatos } = await load();
    fetchMock.mockImplementationOnce(async () => { throw new TypeError('fetch failed'); });
    const sql = getSql();
    const r = sql.query('select 1');
    await vi.advanceTimersByTimeAsync(150);
    await expect(r).resolves.toEqual(LECTURA);
    expect(unsafe).not.toHaveBeenCalled();
    expect(cacheDatos(sql)).toContain('s-maxage=3600');
  });

  it('lo que responde la copia no queda guardado en la CDN', async () => {
    const { getSql, cacheDatos } = await load();
    fetchMock.mockImplementation(responde(500, {}));
    const sql = getSql();
    await sql.query('select 1');
    expect(cacheDatos(sql)).toBe('s-maxage=30');
  });

  it('429: usa la copia y espera solo 30 s', async () => {
    const { getSql } = await load();
    fetchMock.mockImplementation(async () => new Response('<html>429</html>', { status: 429 }));
    await expect(getSql().query('select 1')).resolves.toEqual(COPIA);
    vi.advanceTimersByTime(29_999);
    await getSql().query('select 1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await getSql().query('select 1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('colgada: a los 9 s pasa a la copia; solo la segunda seguida la descarta', async () => {
    const { getSql } = await load();
    fetchMock.mockImplementation(colgada);
    const consultar = async () => {
      const r = getSql().query('select 1');
      await vi.advanceTimersByTimeAsync(9_000);
      return r;
    };
    await expect(consultar()).resolves.toEqual(COPIA);
    await expect(consultar()).resolves.toEqual(COPIA);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await getSql().query('select 1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['con código 57014', responde(504, { code: '57014' })],
    ['con HTML', async () => new Response('<html>504</html>', { status: 504 })],
  ])('504 %s: cuenta como consulta lenta, solo la segunda seguida descarta la base', async (_caso, respuesta) => {
    const { getSql } = await load();
    fetchMock.mockImplementation(respuesta);
    await expect(getSql().query('select 1')).resolves.toEqual(COPIA);
    await expect(getSql().query('select 1')).resolves.toEqual(COPIA);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await getSql().query('select 1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('503 (sin conexiones libres): se reintenta, y solo la segunda consulta seguida descarta la base', async () => {
    const { getSql } = await load();
    fetchMock.mockImplementation(async () => new Response('ocupado', { status: 503 }));
    const consultar = async () => {
      const r = getSql().query('select 1');
      await vi.advanceTimersByTimeAsync(150);
      return r;
    };
    await expect(consultar()).resolves.toEqual(COPIA);
    await expect(consultar()).resolves.toEqual(COPIA);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    await consultar();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('una respuesta buena entre dos tiempos agotados reinicia la cuenta', async () => {
    const { getSql } = await load();
    for (const lenta of [true, false, true]) {
      fetchMock.mockImplementation(lenta ? colgada : responde(200, CUERPO));
      const r = getSql().query('select 1');
      await vi.advanceTimersByTimeAsync(9_000);
      await r;
    }
    fetchMock.mockImplementation(responde(200, CUERPO));
    await expect(getSql().query('select 1')).resolves.toEqual(LECTURA);
  });

  it('un error de la consulta conserva su SQLSTATE y no cambia de base', async () => {
    const { getSql } = await load();
    fetchMock.mockImplementation(responde(400, { code: '42501', message: 'permission denied' }));
    await expect(getSql().query('select 1')).rejects.toMatchObject({ code: '42501' });
    expect(unsafe).not.toHaveBeenCalled();
    fetchMock.mockImplementation(responde(200, CUERPO));
    await expect(getSql().query('select 1')).resolves.toEqual(LECTURA);
  });

  it('413: devuelve el error, sin copia ni espera', async () => {
    const { getSql } = await load();
    fetchMock.mockImplementation(async () => new Response('<html>413</html>', { status: 413 }));
    await expect(getSql().query('select 1')).rejects.toMatchObject({ status: 413 });
    expect(unsafe).not.toHaveBeenCalled();
    fetchMock.mockImplementation(responde(200, CUERPO));
    await expect(getSql().query('select 1')).resolves.toEqual(LECTURA);
  });

  it('convierte los tipos igual que el driver de Neon', async () => {
    // [columna, OID, texto de Postgres, valor esperado]
    const casos: [string, number, string | null, unknown][] = [
      ['int4', 23, '3', 3],
      ['int8', 20, '394856500000', '394856500000'],
      ['numeric', 1700, '1.50', '1.50'],
      ['float8', 701, '0.25', 0.25],
      ['bool', 16, 't', true],
      ['fecha_texto', 25, '2026-12-20', '2026-12-20'],
      ['date', 1082, '2026-12-20', new Date(2026, 11, 20)],
      ['timestamptz', 1184, '2026-12-20 07:30:00+00', new Date('2026-12-20T07:30:00Z')],
      ['jsonb', 3802, '[{"rol":"1-2"}]', [{ rol: '1-2' }]],
      ['text_array', 1009, '{a,b}', ['a', 'b']],
      ['nulo', 23, null, null],
    ];
    const { getSql } = await load();
    fetchMock.mockImplementation(
      responde(200, {
        fields: casos.map(([name, dataTypeID]) => ({ name, dataTypeID })),
        rows: [casos.map(([, , texto]) => texto)],
      }),
    );
    await expect(getSql().query('select 1')).resolves.toEqual([
      Object.fromEntries(casos.map(([nombre, , , valor]) => [nombre, valor])),
    ]);
  });

  it('Neon caído: las transacciones siguen y solo fallan las capas', async () => {
    const { getSql, getSqlCapas } = await load();
    neonQuery.mockRejectedValue(dbError());
    await expect(getSqlCapas().query('select 1')).rejects.toThrow('boom');
    await expect(getSql().query('select 1')).resolves.toEqual(LECTURA);
    expect(unsafe).not.toHaveBeenCalled();
  });

  it('base de lectura caída: las capas siguen saliendo de Neon', async () => {
    const { getSql, getSqlCapas } = await load();
    fetchMock.mockImplementation(responde(500, {}));
    await getSql().query('select 1');
    await expect(getSqlCapas().query('select 1')).resolves.toEqual([{ from: 'neon' }]);
  });
});

describe('la copia de respaldo', () => {
  beforeEach(() => {
    neonQuery.mockRejectedValue(dbError());
  });

  it('no encadena consultas en una misma conexión del pooler', async () => {
    const { getSql } = await load();
    await getSql().query('select 1');
    expect(crearCliente.mock.calls[0][1]).toMatchObject({ prepare: false, max_pipeline: 0 });
  });

  it('una consulta colgada se reintenta en una conexión nueva', async () => {
    const { getSql } = await load();
    unsafe.mockReturnValueOnce(new Promise(() => {}));
    const r = getSql().query('select 1');
    await vi.advanceTimersByTimeAsync(12_000);
    await expect(r).resolves.toEqual(COPIA);
    expect(crearCliente).toHaveBeenCalledTimes(2);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('si tampoco responde la segunda vez, falla en vez de esperar para siempre', async () => {
    const { getSql } = await load();
    unsafe.mockReturnValue(new Promise(() => {}));
    const r = expect(getSql().query('select 1')).rejects.toThrow('did not answer');
    await vi.advanceTimersByTimeAsync(24_000);
    await r;
  });

  it('un error de la consulta no se reintenta', async () => {
    const { getSql } = await load();
    unsafe.mockRejectedValue(dbError('42501'));
    await expect(getSql().query('select 1')).rejects.toMatchObject({ code: '42501' });
    expect(unsafe).toHaveBeenCalledTimes(1);
  });
});

describe('getSqlCapas', () => {
  it('no usa la copia y espera 5 min tras una caída', async () => {
    const { getSqlCapas } = await load();
    neonQuery.mockRejectedValue(dbError());
    await expect(getSqlCapas().query('select 1')).rejects.toThrow('boom');
    await expect(getSqlCapas().query('select 1')).rejects.toThrow('unavailable');
    expect(neonQuery).toHaveBeenCalledTimes(1);
    expect(unsafe).not.toHaveBeenCalled();
  });

  it('una capa sin cargar conserva su código y no cuenta como caída', async () => {
    const { getSqlCapas } = await load();
    neonQuery.mockRejectedValue(dbError('42P01'));
    await expect(getSqlCapas().query('select 1')).rejects.toMatchObject({ code: '42P01' });
    await expect(getSqlCapas().query('select 1')).rejects.toMatchObject({ code: '42P01' });
  });
});

describe('marcas de servicio', () => {
  it('tras usar la copia una vez, el éxito siguiente se anota de inmediato', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('LECTURA_URL', 'https://lectura.test/sql');
    vi.stubEnv('LECTURA_KEY', 'clave');
    const { getSql } = await load();
    await getSql().query('select 1');
    fetchMock.mockImplementation(responde(429, {}));
    await getSql().query('select 1');
    vi.advanceTimersByTime(30_000);
    fetchMock.mockImplementation(responde(200, CUERPO));
    await getSql().query('select 1');
    expect(begin).toHaveBeenCalledTimes(3);
  });

  const marcar = async (entorno: string) => {
    vi.stubEnv('VERCEL_ENV', entorno);
    vi.stubEnv('LECTURA_URL', 'https://lectura.test/sql');
    vi.stubEnv('LECTURA_KEY', 'clave');
    const { getSql } = await load();
    await getSql().query('select 1');
    const exito = begin.mock.calls.length;
    fetchMock.mockImplementation(responde(500, {}));
    await getSql().query('select 1');
    return [exito, begin.mock.calls.length];
  };

  it('producción anota el éxito de la base de lectura y el uso de la copia', async () => {
    expect(await marcar('production')).toEqual([1, 2]);
  });

  it.each(['preview', 'development', ''])('«%s» no anota nada', async (entorno) => {
    expect(await marcar(entorno)).toEqual([0, 0]);
  });
});
