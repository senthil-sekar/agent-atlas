import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const example = new URL('../examples/quote-to-bind/', import.meta.url);
const temporary = mkdtempSync(join(tmpdir(), 'agentatlas-contract-'));
const base = join(temporary, 'base');
const head = join(temporary, 'head');

function run(expectedStatus, command, dir, ...options) {
  const result = spawnSync(process.execPath, [cli, command, '--dir', dir, ...options], { encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.status, expectedStatus, `${command}: ${result.stderr || result.stdout}`);
  return result.stdout;
}

try {
  cpSync(example, base, { recursive: true });
  cpSync(example, head, { recursive: true });
  run(0, 'check', base);
  run(1, 'validate', base);
  run(0, 'impact', base, 'rating-engine');
  run(1, 'impact', base, 'missing-node');
  assert.match(run(0, 'scan', base, '--dry-run'), /^version: 1$/m);

  writeFileSync(join(head, 'agentatlas.yaml'), `
version: 1
system:
  name: Compatibility check
rules:
  noCycles: true
nodes:
  - id: compat-a
    kind: service
  - id: compat-b
    kind: service
edges:
  - from: compat-a
    to: compat-b
  - from: compat-b
    to: compat-a
`);
  run(1, 'check', head);
  run(1, 'validate', head);
  assert.match(run(0, 'review', head, '--base', base), /compat-a -calls-> compat-b/);
  run(0, 'scan', head);
  run(0, 'check', head);
  console.log('CLI compatibility checks passed');
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
