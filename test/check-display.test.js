import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const styles = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

test('將軍標記不會改變棋子的棋盤定位或尺寸', () => {
  const checkedRules = [...styles.matchAll(/\.piece\.checked\s*\{([^}]*)\}/g)];
  assert.ok(checkedRules.length > 0, '將軍狀態仍有視覺樣式');
  for (const [, declarations] of checkedRules) {
    assert.doesNotMatch(declarations, /\b(?:position|right|top|width|height)\s*:/);
  }
});
