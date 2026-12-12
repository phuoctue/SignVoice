import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {parse} from 'yaml';
import {expect, it} from 'vitest';

const spec = parse(readFileSync('docs/openapi.yaml', 'utf8'));
it('documents both permission routes and the independent LEARN/TEACH request contract', () => {
  expect(spec.paths['/api/v1/collection-teaching/owned'].get.responses['200']).toBeDefined();
  const permission = spec.paths['/api/v1/collection-teaching/{id}/permissions'].patch;
  const body = permission.requestBody.content['application/json'].schema;
  expect(body.required).toBeUndefined();
  expect(body.minProperties).toBe(1);
  expect(body.additionalProperties).toBe(false);
  expect(body.properties.allowSaveForLearning.type).toBe('boolean');
  expect(body.properties.allowTeaching.type).toBe('boolean');
  const request = spec.paths['/api/v1/collection-teaching/shared/{code}/request'].post;
  expect(request.requestBody.content['application/json'].schema.properties.kind).toEqual({type: 'string', enum: ['LEARN', 'TEACH'], default: 'TEACH'});
  for (const path of ['/api/v1/collection-teaching/shared/{code}', '/api/v1/collection-teaching/{id}/requests']) {
    expect(spec.paths[path].get.parameters.find((parameter: {name: string}) => parameter.name === 'kind').schema.enum).toEqual(['LEARN', 'TEACH']);
  }
  expect(spec.components.schemas.CollectionTeachingGrant.required).toContain('kind');
  expect(spec.components.schemas.CollectionTeachingGrant.properties.retryAt.nullable).toBe(true);
});

it('resolves all teaching URLs against the published servers and advertises ten owned items per page', () => {
  const paths = ['/owned', '/{id}/permissions', '/shared/{code}', '/shared/{code}/request', '/{id}/requests',
    '/requests/{id}/approve', '/requests/{id}/reject', '/requests/{id}/revoke', '/granted', '/{id}/lesson'];
  for (const suffix of paths) {
    const path = `/api/v1/collection-teaching${suffix}`;
    expect(spec.paths[path]).toBeDefined();
    const resolved = path.replace('{id}', 'a'.repeat(24)).replace('{code}', 'b'.repeat(32));
    for (const server of spec.servers) expect(new URL(server.url.replace(/\/$/, '') + resolved, 'http://localhost:3000').pathname).toBe(resolved);
  }
  expect(Object.keys(spec.paths).filter(path => path.startsWith('/collection-teaching'))).toEqual([]);
  expect(spec.paths['/api/v1/collection-teaching/owned'].get.description).toContain('10 collections/page');
});

it('recognizes every teaching route in docs coverage, including enum-generated review actions', () => {
  const result = spawnSync(process.execPath, ['--require', 'tsx/cjs', 'scripts/check-api-coverage.ts'], {encoding: 'utf8'});
  expect(result.error).toBeUndefined();
  const routes = result.stdout.split('\n').filter(line => line.includes('/api/v1/collection-teaching/'));
  expect(routes).toHaveLength(10);
  expect(routes.every(line => line.includes('✅'))).toBe(true);
  expect(routes.some(line => line.includes('/requests/:id/approve'))).toBe(true);
});
