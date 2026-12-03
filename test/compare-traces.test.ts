import { describe, expect, it } from 'vitest';
import { buildAtlas } from '../src/build.js';
import { compareWithTraces, describeTraceComparison } from '../src/drift.js';
import { EXAMPLE, project } from './helpers.js';

const attr = (key: string, v: string) => ({ key, value: { stringValue: v } });
const span = (service: string, spanId: string, kind: string, parentSpanId?: string) => ({
  resource: { attributes: [attr('service.name', service)] },
  scopeSpans: [{ spans: [{ traceId: 't', spanId, ...(parentSpanId ? { parentSpanId } : {}), name: 'op', kind, startTimeUnixNano: spanId }] }],
});
const keys = (edges: Array<{ from: string; kind: string; to: string }>) => edges.map((e) => `${e.from}-${e.kind}-${e.to}`);

describe('compare-traces', () => {
  it('finds the declared connection the example traces never show', () => {
    const c = compareWithTraces(buildAtlas(EXAMPLE).atlas);
    expect(keys(c.undeclared)).toEqual([]);
    expect(keys(c.unseen)).toEqual(['quote-api-stores-redis']);
    expect(c.confirmed).toHaveLength(8);
  });

  it('separates traced-only, declared-only, and confirmed connections', () => {
    const root = project({
      'agentatlas.yaml': `
version: 1
system: { name: t }
nodes:
  - { id: gateway, kind: service }
  - { id: quote-api, kind: service }
  - { id: rating-engine, kind: service }
  - { id: legacy, kind: service }
  - { id: batch, kind: service }
edges:
  - { from: gateway, to: quote-api, kind: calls }
  - { from: gateway, to: quote-api, kind: depends }
  - { from: quote-api, to: rating-engine, kind: calls }
  - { from: batch, to: quote-api, kind: calls }
`,
      // gateway -> quote-api -> legacy, as client/server span pairs across services.
      'traces/t.json': JSON.stringify({ resourceSpans: [
        span('Gateway', '1', 'SPAN_KIND_CLIENT'),
        span('QuoteApi', '2', 'SPAN_KIND_SERVER', '1'),
        span('QuoteApi', '3', 'SPAN_KIND_CLIENT', '2'),
        span('Legacy', '4', 'SPAN_KIND_SERVER', '3'),
      ] }),
    });
    const c = compareWithTraces(buildAtlas(root).atlas);
    expect(keys(c.confirmed)).toEqual(['gateway-calls-quote-api']);
    expect(keys(c.undeclared)).toEqual(['quote-api-calls-legacy']);
    // batch is not in the traces and `depends` isn't traffic, so neither is flagged.
    expect(keys(c.unseen)).toEqual(['quote-api-calls-rating-engine']);

    const text = describeTraceComparison(c);
    expect(text).toContain('Seen in traces, but not declared in code, config, or IaC (1):');
    expect(text).toContain('+ quote-api -calls-> legacy');
    expect(text).toContain('? quote-api -calls-> rating-engine  (declared by manual)');
  });

  it('says so when there is no trace data to compare', () => {
    const root = project({ 'agentatlas.yaml': 'version: 1\nsystem: { name: t }\nnodes:\n  - { id: a, kind: service }\n' });
    const c = compareWithTraces(buildAtlas(root).atlas);
    expect(c.traced).toEqual([]);
    expect(describeTraceComparison(c)).toContain('No trace data in this scan');
  });
});
