import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startDownloadSchema, downloadManifestSchema, downloadPageSchema, errorResponseSchema } from '@pos/contracts';
import { buildOpenApiDocument } from './openapi.ts';

test('workspace download Swagger exposes typed values and valid bootstrap, unchanged, member and history examples', () => {
  const document = buildOpenApiDocument();
  assert.ok(document.components?.schemas?.WorkspaceDownloadEntry);
  assert.match(JSON.stringify(document.components.schemas.WorkspaceDownloadEntry), /party-bank|item-pricing/);
  for (const [path, method, responseSchema] of [['/sync/downloads', 'post', downloadManifestSchema], ['/sync/downloads/{downloadId}/pages', 'get', downloadPageSchema]] as const) {
    const operation = document.paths?.[path]?.[method]; assert.ok(operation?.summary && operation.description);
    assert.deepEqual(operation.security, [{ bearerAuth: [] }]);
    if (method === 'post') {
      const body = operation.requestBody; assert.ok(body && 'content' in body && body.required);
      for (const example of Object.values(body.content['application/json']?.examples ?? {})) {
        assert.ok(example && typeof example === 'object' && 'value' in example); startDownloadSchema.parse(example.value);
      }
    }
    for (const [status, response] of Object.entries(operation.responses)) {
      assert.ok('content' in response); const json = response.content?.['application/json']; assert.ok(json);
      if (Number(status) >= 400) errorResponseSchema.parse(json.example);
      else for (const example of Object.values(json.examples ?? {})) {
        assert.ok(example && typeof example === 'object' && 'value' in example); responseSchema.parse(example.value);
      }
    }
  }
});
