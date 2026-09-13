import { randomBytes, randomUUID } from 'node:crypto';
import { createTestHarness } from 'wrangler';

export async function startHarness() {
  const server = createTestHarness({ workers: [{ configPath: './wrangler.jsonc' }] });
  const worker = server.getWorker();
  await server.listen();
  await worker.applyD1Migrations('DB');

  async function request(path, { method = 'GET', token, body, expected = 200 } = {}) {
    const headers = {};
    if (token) headers['X-Player-Token'] = token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await server.fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (response.status !== expected) {
      throw new Error(`${method} ${path}: expected ${expected}, got ${response.status}: ${JSON.stringify(data)}`);
    }
    return data;
  }

  return {
    server,
    request,
    postRoom: (token, body, expected = 200) => request('/api/rooms', { method: 'POST', token, body, expected }),
    getRoom: (token, room) => request(`/api/rooms?room=${encodeURIComponent(room)}`, { token }),
  };
}

export function roomId(prefix) {
  return `${prefix}${randomBytes(4).toString('hex')}`.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function playerToken() {
  return randomUUID();
}
