import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { loadConfig } from '../dist/config.js';
import { buildAtlas } from '../dist/build.js';
import { AtlasGraph } from '../dist/graph.js';
import { pack } from '../dist/pack.js';
import { renderSystemMd } from '../dist/render/system-md.js';
import { estimateTokens } from '../dist/util.js';

const cases = [
  ['GoogleCloudPlatform/microservices-demo', 'a90a1c8ae12a847ede134c2c2731e7af721cd437', {
    frontend: 'adservice cartservice checkoutservice currencyservice productcatalogservice recommendationservice shippingservice shoppingassistantservice',
    checkoutservice: 'cartservice currencyservice emailservice paymentservice productcatalogservice shippingservice',
    recommendationservice: 'productcatalogservice',
  }],
  ['open-telemetry/opentelemetry-demo', '64e6e8d48ea10d91f2e221d62b727f0c74440ef8', {
    checkout: 'cart currency email flagd kafka otel-collector payment product-catalog shipping',
  }],
  ['dockersamples/example-voting-app', '63e9150ca17af4ed05880d4245e486481f73fcb4', {
    result: 'db', vote: 'redis', worker: 'db redis',
  }],
];

const [, , root, task, mode] = process.argv;
if (!root) throw Error('Usage: node bench/validate.mjs <checkout-parent> [service full|pack]');
let hits = 0, misses = 0, extras = 0, full = 0, compact = 0;
for (const [repo, sha, tasks] of cases) {
  if (task && !Object.hasOwn(tasks, task)) continue;
  const dir = join(root, repo.split('/')[1]);
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
  if (git('rev-parse', 'HEAD') !== sha || git('status', '--porcelain')) {
    throw Error('Expected clean ' + repo + ' at ' + sha);
  }
  const config = loadConfig(dir);
  if (repo === 'dockersamples/example-voting-app' && !process.env.ATLAS_INCLUDE_TESTS) {
    config.scan.exclude.push('result/docker-compose.test.yml');
  }
  const { atlas } = buildAtlas(dir, config);
  const graph = new AtlasGraph(atlas);
  const system = renderSystemMd(graph);
  for (const [id, names] of Object.entries(tasks)) {
    if (task && task !== id) continue;
    const expected = names.split(' ');
    const actual = new Set(atlas.edges.filter(e => e.from === id).map(e => e.to));
    const missing = expected.filter(x => !actual.has(x));
    const extra = [...actual].filter(x => !expected.includes(x));
    const context = graph.nodes.has(id) ? pack(graph, id) : '';
    if (task && task === id) {
      if (!['full', 'pack'].includes(mode)) throw Error('Choose full or pack');
      console.log('Use only the following map. List direct outgoing dependency IDs of ' + id +
        ' as a JSON array. Exclude callers and transitive dependencies.\n' + (mode === 'full' ? system : context));
      process.exit(0);
    }
    hits += expected.length - missing.length;
    misses += missing.length;
    extras += extra.length;
    full += estimateTokens(system);
    compact += estimateTokens(context);
    console.log(id, { missing, extra, full: estimateTokens(system), pack: estimateTokens(context) });
    if (!context || missing.length || extra.length) process.exitCode = 1;
  }
}
if (task) throw Error('Unknown task ' + task);
console.log({ hits, misses, extras, full, compact });
