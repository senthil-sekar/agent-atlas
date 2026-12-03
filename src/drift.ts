import type { Atlas, AtlasEdge, AtlasNode } from './model.js';

export interface Drift {
  addedNodes: string[];
  removedNodes: string[];
  changedNodes: Array<{ id: string; changes: string[] }>;
  addedEdges: string[];
  removedEdges: string[];
}

const edgeKey = (e: AtlasEdge) => `${e.from} -${e.kind}-> ${e.to}`;

function nodeChanges(a: AtlasNode, b: AtlasNode): string[] {
  const changes: string[] = [];
  if (a.kind !== b.kind) changes.push(`kind ${a.kind} → ${b.kind}`);
  const at = new Set(a.tech ?? []), bt = new Set(b.tech ?? []);
  const added = [...bt].filter((t) => !at.has(t)), removed = [...at].filter((t) => !bt.has(t));
  if (added.length) changes.push(`tech +${added.join(', +')}`);
  if (removed.length) changes.push(`tech -${removed.join(', -')}`);
  const ae = new Set((a.endpoints ?? []).map((e) => `${e.method} ${e.path}`));
  const be = new Set((b.endpoints ?? []).map((e) => `${e.method} ${e.path}`));
  const addedE = [...be].filter((e) => !ae.has(e)), removedE = [...ae].filter((e) => !be.has(e));
  if (addedE.length) changes.push(`endpoints +${addedE.join(', +')}`);
  if (removedE.length) changes.push(`endpoints -${removedE.join(', -')}`);
  const am = new Set((a.messages ?? []).map((m) => m.name));
  const bm = new Set((b.messages ?? []).map((m) => m.name));
  const addedM = [...bm].filter((m) => !am.has(m)), removedM = [...am].filter((m) => !bm.has(m));
  if (addedM.length) changes.push(`messages +${addedM.join(', +')}`);
  if (removedM.length) changes.push(`messages -${removedM.join(', -')}`);
  return changes;
}

/** Compare the committed atlas (`before`) with a fresh scan (`after`). Trace counts are ignored. */
export function diffAtlas(before: Atlas, after: Atlas): Drift {
  const bn = new Map(before.nodes.map((n) => [n.id, n]));
  const an = new Map(after.nodes.map((n) => [n.id, n]));
  const be = new Set(before.edges.map(edgeKey));
  const ae = new Set(after.edges.map(edgeKey));
  return {
    addedNodes: [...an.keys()].filter((k) => !bn.has(k)),
    removedNodes: [...bn.keys()].filter((k) => !an.has(k)),
    changedNodes: [...an.values()].filter((n) => bn.has(n.id))
      .map((n) => ({ id: n.id, changes: nodeChanges(bn.get(n.id)!, n) }))
      .filter((c) => c.changes.length),
    addedEdges: [...ae].filter((k) => !be.has(k)),
    removedEdges: [...be].filter((k) => !ae.has(k)),
  };
}

export const hasDrift = (d: Drift) =>
  d.addedNodes.length + d.removedNodes.length + d.changedNodes.length + d.addedEdges.length + d.removedEdges.length > 0;

export function describeDrift(d: Drift): string {
  if (!hasDrift(d)) return 'No drift: the committed atlas matches the code.';
  const lines = ['Drift detected between .agentatlas/atlas.yaml and the current code:'];
  const section = (title: string, items: string[]) => { if (items.length) lines.push(`${title}:`, ...items.map((i) => `  ${i}`)); };
  section('Nodes added', d.addedNodes.map((i) => `+ ${i}`));
  section('Nodes removed', d.removedNodes.map((i) => `- ${i}`));
  section('Nodes changed', d.changedNodes.map((c) => `~ ${c.id}: ${c.changes.join('; ')}`));
  section('Edges added', d.addedEdges.map((i) => `+ ${i}`));
  section('Edges removed', d.removedEdges.map((i) => `- ${i}`));
  lines.push('Run `agentatlas scan` and commit the result if these changes are intended.');
  return lines.join('\n');
}

/** Edge kinds traces can show. `depends` (compose `depends_on` and the like) is a start-up order, not runtime traffic. */
const RUNTIME_KINDS: ReadonlySet<AtlasEdge['kind']> = new Set(['calls', 'publishes', 'consumes', 'stores']);

export interface TraceComparison {
  /** Node ids that appear in the traces at all. */
  traced: string[];
  /** Seen in traces, but no code, config, IaC, or manual entry declares it. */
  undeclared: AtlasEdge[];
  /**
   * Declared, starting from a node the traces do cover, but never seen in them. Weaker evidence than
   * `undeclared`: the connection may be unused, or just missing from this trace sample.
   */
  unseen: AtlasEdge[];
  confirmed: AtlasEdge[];
}

/** Compare what code, config, and IaC declare with what traces show, using each edge's recorded sources. */
export function compareWithTraces(atlas: Atlas): TraceComparison {
  const seen = (sources: readonly string[]) => sources.includes('otel');
  const traced = new Set(atlas.nodes.filter((n) => seen(n.sources)).map((n) => n.id));
  const result: TraceComparison = { traced: [...traced], undeclared: [], unseen: [], confirmed: [] };
  for (const e of atlas.edges) {
    if (!RUNTIME_KINDS.has(e.kind)) continue;
    const declared = e.sources.some((s) => s !== 'otel');
    if (seen(e.sources)) (declared ? result.confirmed : result.undeclared).push(e);
    else if (traced.has(e.from)) result.unseen.push(e);
  }
  return result;
}

export function describeTraceComparison(c: TraceComparison): string {
  if (!c.traced.length) return 'No trace data in this scan, so there is nothing to compare. Add trace files (see `agentatlas fetch-traces`) and run again.';
  const lines = [`Compared the map with traces (${c.traced.length} nodes seen in traces, ${c.confirmed.length} connections confirmed).`];
  if (c.undeclared.length) {
    lines.push('', `Seen in traces, but not declared in code, config, or IaC (${c.undeclared.length}):`,
      ...c.undeclared.map((e) => `  + ${edgeKey(e)}`));
  }
  if (c.unseen.length) {
    lines.push('', `Declared, but not seen in traces (${c.unseen.length}). It may be unused, or just not in this trace sample:`,
      ...c.unseen.map((e) => `  ? ${edgeKey(e)}  (declared by ${e.sources.join(', ')})`));
  }
  if (!c.undeclared.length && !c.unseen.length) lines.push('Every traced connection is declared, and every declared connection from a traced node was seen.');
  return lines.join('\n');
}
