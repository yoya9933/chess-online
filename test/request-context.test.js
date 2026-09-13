import test from 'node:test';
import assert from 'node:assert/strict';
import { requestJson } from '../worker/shared.js';

test('POST body is parsed once and shared within one request context', async () => {
  let parses = 0;
  const body = { action: 'move', roomId: 'ABC123' };
  const request = {
    clone() {
      return { json: async () => { parses += 1; return body; } };
    },
  };
  const context = {};
  const [first, second] = await Promise.all([
    requestJson(request, context),
    requestJson(request, context),
  ]);

  assert.equal(first, body);
  assert.equal(second, body);
  assert.equal(parses, 1);
});
