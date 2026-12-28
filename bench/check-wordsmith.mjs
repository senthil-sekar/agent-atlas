import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

const root = process.argv[2];
if (!root) throw new Error('Usage: node bench/check-wordsmith.mjs <wordsmith-checkout>');

const api = readFileSync(join(root, 'api/src/main/java/Main.java'), 'utf8');
const handlers = Object.fromEntries([...api.matchAll(/server\.createContext\("([^"]+)",\s*(.+)\);/g)]
  .map(([, route, handler]) => [route, handler]));
assert.match(handlers['/noun'] ?? '', /randomWord\("nouns"\)/);
assert.match(handlers['/adjective'] ?? '', /randomWord\("adjectives"\)/);
for (const route of ['/action', '/verb']) {
  const handler = handlers[route];
  assert.ok(handler, `Missing ${route}`);
  const declaration = api.split('\n').find(line => line.includes(` ${handler} =`));
  assert.match(declaration ?? handler, /randomWord\("verbs"\)/);
}

const client = readFileSync(join(root, 'web/static/app.js'), 'utf8');
const requests = [];
const scope = {};
const http = {
  get(url) {
    requests.push(url);
    return { then(callback) { callback({ data: { word: 'runs' }, headers: () => ({ source: 'test-api' }) }); } };
  },
};
const angular = {
  module() {
    return { controller(_name, initialize) { initialize(scope, http, () => {}); } };
  },
};
runInNewContext(client, { angular }, { timeout: 1000 });
assert.deepEqual(requests.sort(), [
  '/words/action', '/words/adjective?a=1', '/words/adjective?n=2', '/words/noun?n=1', '/words/noun?n=2',
]);
assert.equal(scope.verb.word, 'runs');
assert.equal(scope.verb.hostname, 'test-api');
console.log('Wordsmith API route declarations and executable browser controller checks passed');
