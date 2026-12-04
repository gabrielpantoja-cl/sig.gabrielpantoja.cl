import { beforeEach, describe, expect, it, vi } from 'vitest';

const primary = vi.fn();
const unsafe = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query: primary }) }));
vi.mock('postgres', () => ({
  default: () => ({ unsafe, begin: vi.fn().mockResolvedValue(undefined) }),
}));

const dbError = (code?: string) => Object.assign(new Error('boom'), code ? { code } : {});

async function load() {
  // Fresh module per test: the cooldown is module state.
  vi.resetModules();
  return import('./neon');
}

describe('getSql fallback', () => {
  beforeEach(() => {
    primary.mockReset();
    unsafe.mockReset().mockResolvedValue([{ from: 'fallback' }]);
    vi.stubEnv('NEON_DATABASE_URL', 'postgres://primary');
    vi.stubEnv('FALLBACK_DATABASE_URL', 'postgres://fallback');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it.each(['42P01', '42501', '22P02', '57014', '3F000'])(
    'rethrows the query error %s and stays on the primary',
    async (code) => {
      const { getSql, isUsingFallback } = await load();
      primary.mockRejectedValue(dbError(code));
      await expect(getSql().query('select 1')).rejects.toMatchObject({ code });
      expect(unsafe).not.toHaveBeenCalled();
      expect(isUsingFallback()).toBe(false);
    },
  );

  it.each([undefined, '28P01', '53300', '57P01', '08006', 'XX000'])(
    'falls back when Neon is unavailable (code %s)',
    async (code) => {
      const { getSql, isUsingFallback } = await load();
      primary.mockRejectedValue(dbError(code));
      await expect(getSql().query('select 1')).resolves.toEqual([{ from: 'fallback' }]);
      expect(isUsingFallback()).toBe(true);
    },
  );
});
