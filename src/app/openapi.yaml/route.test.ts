import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { GET } from './route';
import { APP_VERSION } from '@/lib/version';

describe('GET /openapi.yaml', () => {
  it('entrega la especificación vigente como YAML', async () => {
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/yaml; charset=utf-8');
    const body = await res.text();
    expect(body).toBe(readFileSync(new URL('../../../docs/openapi.yaml', import.meta.url), 'utf8'));
    const spec = parse(body);
    expect(spec.openapi).toMatch(/^3\.1/);
    // La versión del contrato publicado es la del sitio.
    expect(spec.info.version).toBe(APP_VERSION);
  });
});
