import { diffAtlas, hasDrift } from '../drift.js';
import { AtlasGraph } from '../graph.js';
import type { Atlas, AtlasEdge } from '../model.js';

const edgeKey = (edge: AtlasEdge) => `${edge.from} -${edge.kind}-> ${edge.to}`;

export function renderReview(before: Atlas, after: Atlas): string {
  const drift = diffAtlas(before, after);
  const title = '<!-- agentatlas-review -->\n## Agent Atlas architecture review';
  if (!hasDrift(drift)) return `${title}\n\nNo architecture changes detected.\n`;

  const lines = [title];
  const section = (heading: string, items: string[]) => {
    if (!items.length) return;
    lines.push('', `### ${heading} (${items.length})`, '');
    for (const item of items.slice(0, 30)) {
      lines.push('    ' + item.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 250));
    }
    if (items.length > 30) lines.push(`    … ${items.length - 30} more`);
  };
  section('Nodes added', drift.addedNodes);
  section('Nodes removed', drift.removedNodes);
  section('Nodes changed', drift.changedNodes.map(({ id, changes }) => `${id} · ${changes.join(', ')}`));
  section('Links added', drift.addedEdges);
  section('Links removed', drift.removedEdges);

  const changed = new Set([...drift.addedNodes, ...drift.removedNodes, ...drift.changedNodes.map(n => n.id)]);
  const links = new Set([...drift.addedEdges, ...drift.removedEdges]);
  for (const edge of [...before.edges, ...after.edges]) {
    if (links.has(edgeKey(edge))) changed.add(edge.from);
  }
  const upstream = new Set<string>();
  for (const atlas of [before, after]) {
    const graph = new AtlasGraph(atlas);
    for (const id of changed) {
      if (!graph.nodes.has(id)) continue;
      for (const { node } of graph.impact(id)) {
        if (node && !changed.has(node.id)) upstream.add(node.id);
      }
    }
  }
  section('Other upstream nodes to review (up to 5 hops)', [...upstream].sort());
  return lines.join('\n') + '\n';
}
