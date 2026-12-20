import { expect, it } from 'vitest';
import { renderReview } from '../src/render/review.js';
import type { Atlas } from '../src/model.js';
import { renderView } from '../src/render/view.js';

it('embeds atlas data without allowing it to terminate the script element', () => {
  const name = '</script><img src=x onerror=alert(1)>';
  const html = renderView({ version: 1, system: { name }, flows: [], nodes: [], edges: [] });
  const dataBlock = html.match(/<script type="application\/json" id="atlas">([^<]*)<\/script>/);
  expect(JSON.parse(dataBlock?.[1] ?? '')).toEqual({ name, nodes: [], edges: [] });
  expect(html).not.toContain(name);
});

it('includes upstream impact from the base when a dependency is removed', () => {
  const before: Atlas = {
    version: 1, system: { name: 'Test' }, flows: [],
    nodes: ['web', 'cart', 'db'].map(id => ({ id, kind: 'service', sources: ['manual'] })),
    edges: [
      { from: 'web', to: 'cart', kind: 'calls', sources: ['manual'] },
      { from: 'cart', to: 'db', kind: 'stores', sources: ['manual'] },
    ],
  };
  const report = renderReview(before, { ...before, edges: [] });
  expect(report).toContain('cart -stores-> db');
  expect(renderReview(before, { ...before, edges: before.edges.slice(0, 1) }))
    .toContain('### Other upstream nodes to review (up to 5 hops) (1)\n\n    web');
});
