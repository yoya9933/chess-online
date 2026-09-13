import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const version = readFileSync(new URL('../VERSION', import.meta.url), 'utf8').trim();

export function assertCurrentShell(serviceWorker) {
  assert.ok(serviceWorker.includes(`chuhe-shell-v${version}`));
}
