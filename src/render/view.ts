import type { Atlas } from '../model.js';

/** Embed data safely even when an atlas contains an HTML closing tag. */
export function renderView(atlas: Atlas): string {
  const data = JSON.stringify({
    name: atlas.system.name, nodes: atlas.nodes, edges: atlas.edges,
  }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agent Atlas</title>
<style>
  :root { color-scheme: light dark; font: 16px/1.5 system-ui, sans-serif; }
  body { max-width: 76rem; margin: auto; padding: 2rem clamp(1rem, 4vw, 3rem); }
  header { border-bottom: 1px solid GrayText; margin-bottom: 1.5rem; }
  header p { margin-bottom: 0; color: GrayText; }
  h1 { margin-top: .2rem; }
  input, select, button { font: inherit; color: inherit; }
  input, select { display: block; width: min(100%, 36rem); margin: .25rem 0 1rem; }
  main { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 1rem; }
  section { border: 1px solid GrayText; border-radius: .65rem; padding: 1rem; overflow-wrap: anywhere; }
  section:nth-child(2) { border-width: 2px; }
  h2 { margin-top: 0; font-size: 1.1rem; }
  ul { list-style: none; padding: 0; margin: 0; }
  li { margin-bottom: .5rem; }
  button { width: 100%; text-align: start; cursor: pointer; padding: .45rem .65rem; }
  small { display: block; }
  @media (max-width: 48rem) { main { grid-template-columns: 1fr; } }
</style>
<header><p>Agent Atlas</p><h1 id="title"></h1></header>
<label for="filter">Find a node</label>
<input id="filter" type="search" autocomplete="off">
<label for="node">Selected node</label>
<select id="node"></select>
<main>
  <section><h2>Incoming links →</h2><ul id="incoming"></ul></section>
  <section aria-live="polite"><h2 id="current">No node selected</h2><p id="detail"></p><p id="description"></p></section>
  <section><h2>→ Outgoing links</h2><ul id="outgoing"></ul></section>
</main>
<script type="application/json" id="atlas">${data}</script>
<script>
  const byId = id => document.getElementById(id);
  const {name, nodes, edges} = JSON.parse(byId('atlas').textContent);
  const lookup = new Map(nodes.map(node => [node.id, node]));
  const filter = byId('filter'), select = byId('node');
  byId('title').textContent = name;
  function renderLinks(id, links, target) {
    const list = byId(id);
    list.replaceChildren();
    for (const edge of links) {
      const peer = edge[target];
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = peer;
      button.disabled = !lookup.has(peer);
      const kind = document.createElement('small');
      kind.textContent = [edge.kind, edge.protocol].filter(Boolean).join(' · ');
      button.append(kind);
      button.addEventListener('click', () => {
        filter.value = '';
        updateOptions(peer);
        select.focus();
      });
      item.append(button);
      list.append(item);
    }
    if (!links.length) {
      const item = document.createElement('li');
      item.textContent = 'None';
      list.append(item);
    }
  }
  function renderNode() {
    const node = lookup.get(select.value);
    byId('current').textContent = node?.id ?? 'No matching node';
    byId('detail').textContent = node ? [node.kind, ...(node.tech ?? []), node.owner, node.repoPath].filter(Boolean).join(' · ') : '';
    byId('description').textContent = node?.description ?? '';
    renderLinks('incoming', node ? edges.filter(e => e.to === node.id) : [], 'from');
    renderLinks('outgoing', node ? edges.filter(e => e.from === node.id) : [], 'to');
  }
  function updateOptions(preferred) {
    const query = filter.value.trim().toLowerCase();
    const matches = nodes.filter(node => [node.id, node.name, node.kind].join(' ').toLowerCase().includes(query));
    select.replaceChildren(...matches.map(node => new Option(node.id, node.id)));
    if (matches.some(node => node.id === preferred)) select.value = preferred;
    select.disabled = matches.length === 0;
    renderNode();
  }
  filter.addEventListener('input', () => updateOptions(select.value));
  select.addEventListener('change', renderNode);
  updateOptions();
</script>
</html>
`;
}
