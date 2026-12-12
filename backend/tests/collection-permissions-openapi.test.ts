import {readFileSync} from 'node:fs';
import {parse} from 'yaml';
import {expect, it} from 'vitest';

const spec = parse(readFileSync('docs/openapi.yaml', 'utf8'));
it('documents both permission routes and the independent LEARN/TEACH request contract', () => {
  expect(spec.paths['/api/v1/collection-teaching/owned'].get.responses['200']).toBeDefined();
  const permission = spec.paths['/api/v1/collection-teaching/{id}/permissions'].patch;
  const body = permission.requestBody.content['application/json'].schema;
  expect(body.required).toEqual(['allowSaveForLearning', 'allowTeaching']);
  expect(body.additionalProperties).toBe(false);
  expect(body.properties.allowSaveForLearning.type).toBe('boolean');
  expect(body.properties.allowTeaching.type).toBe('boolean');
  const request = spec.paths['/collection-teaching/shared/{code}/request'].post;
  expect(request.requestBody.content['application/json'].schema.properties.kind).toEqual({type: 'string', enum: ['LEARN', 'TEACH'], default: 'TEACH'});
  for (const path of ['/collection-teaching/shared/{code}', '/collection-teaching/{id}/requests']) {
    expect(spec.paths[path].get.parameters.find((parameter: {name: string}) => parameter.name === 'kind').schema.enum).toEqual(['LEARN', 'TEACH']);
  }
  expect(spec.components.schemas.CollectionTeachingGrant.required).toContain('kind');
  expect(spec.components.schemas.CollectionTeachingGrant.properties.retryAt.nullable).toBe(true);
});
