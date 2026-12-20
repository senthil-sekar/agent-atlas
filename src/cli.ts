#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { buildAtlas } from './build.js';
import { CONFIG_FILE, ConfigError, initConfig, loadConfig, loadConfigFile } from './config.js';
import { describeDoctor, diagnose } from './doctor.js';
import { compareWithTraces, describeDrift, describeTraceComparison, diffAtlas, hasDrift } from './drift.js';
import { AtlasGraph } from './graph.js';
import { readAtlas, serializeAtlas, writeOutputs } from './io.js';
import { runStdioServer } from './mcp.js';
import { defaultMergeName, emptyMergeConfig, loadMergeSources, mergeAtlases } from './merge.js';
import { discoverRepos, loadWorkspaceSources } from './workspace.js';
import { pack } from './pack.js';
import { renderReview } from './render/review.js';
import { renderView } from './render/view.js';
import { flowDiagram, topologyDiagram } from './render/mermaid.js';
import { describeContractImpact, describeFlow, describeImpact, describeNode, describePath, hopList, summary, type SummaryLevel } from './render/text.js';
import { fetchApplicationInsightsTraces } from './traces/appinsights.js';
import { fetchJaegerTraces } from './traces/jaeger.js';
import { readText } from './util.js';
import { describeValidation, parseProposedDesign, validateAtlas, validateDesign } from './validate.js';
import { VERSION } from './version.js';

const HELP = `agentatlas ${VERSION}: map how your services connect, for humans and AI agents.

Usage: agentatlas <command> [options]

Commands
  init                     Create agentatlas.yaml in the target directory
  scan                     Scan code, config, IaC, and traces; write .agentatlas/atlas.yaml and SYSTEM.md
  check                    Fail (exit 1) if the committed atlas no longer matches the code
  compare-traces           Compare the map with traces; exit 1 if traces show a connection nothing declares
  doctor                   Report what scanners could not resolve, with paste-ready fixes
  summary                  Print a system summary        [--level brief|standard|full] [--max-tokens N]
  show <id>                Show one service, store, topic, or external system
  pack <id>                The smallest map an agent needs before changing <id> [--depth N] [--max-tokens N]
  deps <id>                What <id> depends on          [--depth N]
  callers <id>             What depends on <id>          [--depth N]
  impact <id>              Blast radius of changing <id> [--depth N] [--contract "POST /v1/quotes"]
  path <from> <to>         How a request or message travels from <from> to <to>
  flow [id]                List flows, or show one       [--diagram]
  diagram                  Print a Mermaid diagram       [--focus id] [--depth N] [--out file]
  view                     Export an offline architecture viewer [--out file]
  review                   Compare fresh scans of two revisions [--base dir] [--out file]
  setup <codex|claude>     Register the Agent Atlas MCP server with an installed client
  merge <dir...>           Combine several repos' committed atlases into one [--out dir] [--name] [--config file]
  workspace <dir>          Discover repos under <dir> and merge them into one [--out dir] [--name] [--config file]
  fetch-traces             Fetch traces from Jaeger or Application Insights, write OTLP JSON for \`scan\` to read
                             --source jaeger --url <base> --service <name> [--limit N] [--out file]
                             --source appinsights --app-id <id> [--limit N] [--out file]
                             (Jaeger token: --api-key or JAEGER_TOKEN; App Insights key: --api-key or APPLICATIONINSIGHTS_API_KEY)
  validate [file]          Check a proposed design (a Mermaid flowchart or a {nodes,edges} fragment) against the live atlas
                             With no file: check the live atlas itself against \`rules:\` in agentatlas.yaml. For CI.
  mcp                      Start the MCP server on stdio

Options
  --dir <path>             Project directory (default: current directory)
  --dry-run                scan: print the atlas instead of writing files
  --force                  init: overwrite an existing agentatlas.yaml
  -h, --help               Show help
  -v, --version            Show version
`;

function main(argv: string[]): number | Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      base: { type: 'string' },
      dir: { type: 'string', default: '.' },
      depth: { type: 'string' },
      contract: { type: 'string' },
      level: { type: 'string', default: 'standard' },
      'max-tokens': { type: 'string' },
      focus: { type: 'string' },
      out: { type: 'string' },
      name: { type: 'string' },
      config: { type: 'string' },
      source: { type: 'string' },
      service: { type: 'string' },
      url: { type: 'string' },
      'app-id': { type: 'string' },
      'api-key': { type: 'string' },
      limit: { type: 'string' },
      diagram: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      force: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
      version: { type: 'boolean', short: 'v', default: false },
    },
  });
  const [command, ...args] = positionals;
  const dir = resolve(values.dir!);
  const depth = values.depth ? Number(values.depth) : undefined;

  if (values.version) { console.log(VERSION); return 0; }
  if (values.help || !command) { console.log(HELP); return command || values.help ? 0 : 1; }

  const loadGraph = (): AtlasGraph => {
    const committed = readAtlas(dir);
    if (committed) return new AtlasGraph(committed);
    console.error('(no .agentatlas/atlas.yaml yet; scanning in memory)');
    return new AtlasGraph(buildAtlas(dir).atlas);
  };
  const need = (g: AtlasGraph, query: string | undefined, what = 'id') => {
    if (!query) throw new UsageError(`Missing <${what}>.`);
    const { node, candidates } = g.resolve(query);
    if (!node) {
      throw new UsageError(candidates.length
        ? `"${query}" is ambiguous: ${candidates.map((c) => c.id).join(', ')}`
        : `No node matches "${query}".`);
    }
    return node;
  };

  switch (command) {
    case 'init': {
      const path = initConfig(dir, values.force);
      console.log(`Created ${relative(process.cwd(), path) || CONFIG_FILE}. Next: agentatlas scan`);
      return 0;
    }
    case 'scan': {
      const config = loadConfig(dir);
      const { atlas, warnings, stats } = buildAtlas(dir, config);
      if (values['dry-run']) {
        process.stdout.write(serializeAtlas(atlas));
      } else {
        const written = writeOutputs(dir, atlas);
        const found = Object.entries(stats).filter(([, s]) => s.nodes + s.edges + s.flows > 0)
          .map(([k, s]) => `${k} (${s.nodes} nodes, ${s.edges} edges${s.flows ? `, ${s.flows} flows` : ''})`);
        console.log(`Mapped ${atlas.system.name}: ${atlas.nodes.length} nodes, ${atlas.edges.length} edges, ${atlas.flows.length} flows.`);
        console.log(`Sources: ${found.join('; ') || 'none'}`);
        written.forEach((w) => console.log(`Wrote ${relative(process.cwd(), w)}`));
      }
      warnings.forEach((w) => console.error(`warning: ${w}`));
      return 0;
    }
    case 'check': {
      const committed = readAtlas(dir);
      if (!committed) { console.error('No .agentatlas/atlas.yaml to check. Run `agentatlas scan` first.'); return 1; }
      const drift = diffAtlas(committed, buildAtlas(dir).atlas);
      console.log(describeDrift(drift));
      return hasDrift(drift) ? 1 : 0;
    }
    case 'compare-traces': {
      const c = compareWithTraces(buildAtlas(dir).atlas);
      console.log(describeTraceComparison(c));
      return !c.traced.length || c.undeclared.length ? 1 : 0;
    }
    case 'doctor': {
      console.log(describeDoctor(diagnose(loadGraph().atlas)));
      return 0;
    }
    case 'pack': {
      const g = loadGraph();
      const n = need(g, args[0]);
      console.log(pack(g, n.id, { depth, maxTokens: values['max-tokens'] ? Number(values['max-tokens']) : undefined }));
      return 0;
    }
    case 'summary': {
      const level = values.level as SummaryLevel;
      if (!['brief', 'standard', 'full'].includes(level)) throw new UsageError('--level must be brief, standard, or full');
      console.log(summary(loadGraph(), level, values['max-tokens'] ? Number(values['max-tokens']) : undefined));
      return 0;
    }
    case 'show': {
      const g = loadGraph();
      console.log(describeNode(g, need(g, args[0])));
      return 0;
    }
    case 'deps':
    case 'callers': {
      const g = loadGraph();
      const n = need(g, args[0]);
      const hops = command === 'deps' ? g.dependencies(n.id, depth ?? 1) : g.callers(n.id, depth ?? 1);
      console.log(`${command === 'deps' ? `${n.id} depends on` : `Used by (${n.id})`}:\n${hopList(hops)}`);
      return 0;
    }
    case 'impact': {
      const g = loadGraph();
      const n = need(g, args[0]);
      if (values.contract) console.log(describeContractImpact(g, n, values.contract, g.impactOfContract(n.id, values.contract, depth ?? 5)));
      else console.log(describeImpact(g, n, g.impact(n.id, depth ?? 5)));
      return 0;
    }
    case 'path': {
      const g = loadGraph();
      const a = need(g, args[0], 'from'), b = need(g, args[1], 'to');
      const p = g.path(a.id, b.id);
      console.log(p ? describePath(p) : `No dependency path from ${a.id} to ${b.id}.`);
      return p ? 0 : 1;
    }
    case 'flow': {
      const g = loadGraph();
      if (!args[0]) {
        console.log(g.atlas.flows.map((f) => `${f.id}  ${f.name}`).join('\n') || 'No flows recorded.');
        return 0;
      }
      const f = g.findFlow(args[0]);
      if (!f) throw new UsageError(`No flow matches "${args[0]}".`);
      console.log(values.diagram ? flowDiagram(f, g.atlas) : describeFlow(f));
      return 0;
    }
    case 'diagram': {
      const g = loadGraph();
      const focus = values.focus ? need(g, values.focus).id : undefined;
      const mermaid = topologyDiagram(g, { focus, depth });
      if (values.out) {
        writeFileSync(values.out, values.out.endsWith('.md') ? `\`\`\`mermaid\n${mermaid}\n\`\`\`\n` : `${mermaid}\n`);
        console.log(`Wrote ${values.out}`);
      } else console.log(mermaid);
      return 0;
    }
    case 'view': {
      const out = values.out ?? join(dir, 'agentatlas.html');
      writeFileSync(out, renderView(loadGraph().atlas));
      console.log(`Wrote ${out}`);
      return 0;
    }
    case 'review': {
      if (!values.base) throw new UsageError('review requires --base <checkout directory>');
      const report = renderReview(buildAtlas(resolve(values.base)).atlas, buildAtlas(dir).atlas);
      if (values.out) writeFileSync(values.out, report);
      else process.stdout.write(report);
      return 0;
    }
    case 'setup': {
      const client = args[0];
      if (client !== 'codex' && client !== 'claude') throw new UsageError('Usage: agentatlas setup <codex|claude>');
      const options = client === 'claude' ? ['--scope', 'local'] : [];
      const result = spawnSync(client, ['mcp', 'add', ...options, 'agentatlas', '--',
        'npx', '-y', `@senthil-sekar/agentatlas@${VERSION}`, 'mcp'], { cwd: dir, stdio: 'inherit' });
      if (result.error) throw new UsageError(`Could not run ${client}: ${result.error.message}`);
      return result.status ?? 1;
    }
    case 'merge': {
      if (args.length < 2) throw new UsageError('Usage: agentatlas merge <dir1> <dir2> [...] --out <dir> [--name "System name"] [--config file]');
      if (!values.out) throw new UsageError('merge requires --out <dir> to write the combined atlas.yaml and SYSTEM.md');
      const inputs = loadMergeSources(args);
      const base = values.config ? loadConfigFile(resolve(values.config)) : emptyMergeConfig(defaultMergeName(inputs));
      const mergeConfig = values.name ? { ...base, system: { ...base.system, name: values.name } } : base;
      const atlas = mergeAtlases(inputs, mergeConfig);
      const written = writeOutputs(values.out, atlas);
      console.log(`Merged ${inputs.length} repos into ${atlas.system.name}: ${atlas.nodes.length} nodes, ${atlas.edges.length} edges, ${atlas.flows.length} flows.`);
      written.forEach((w) => console.log(`Wrote ${relative(process.cwd(), w)}`));
      return 0;
    }
    case 'workspace': {
      if (!args[0]) throw new UsageError('Usage: agentatlas workspace <dir> --out <dir> [--name "System name"] [--config file]');
      if (!values.out) throw new UsageError('workspace requires --out <dir> to write the combined atlas.yaml and SYSTEM.md');
      const repos = discoverRepos(resolve(args[0]));
      if (!repos.length) throw new UsageError(`No repos found under ${args[0]} (looked for subdirectories with a .git checkout or an agentatlas.yaml/atlas.yaml).`);
      const sources = loadWorkspaceSources(repos);
      sources.filter((s) => !s.committed).forEach((s) => console.error(`(no .agentatlas/atlas.yaml in ${relative(process.cwd(), s.dir)}; scanning in memory)`));
      const base = values.config ? loadConfigFile(resolve(values.config)) : emptyMergeConfig(defaultMergeName(sources));
      const mergeConfig = values.name ? { ...base, system: { ...base.system, name: values.name } } : base;
      const atlas = mergeAtlases(sources, mergeConfig);
      const written = writeOutputs(values.out, atlas);
      console.log(`Scanned workspace (${repos.length} repos) into ${atlas.system.name}: ${atlas.nodes.length} nodes, ${atlas.edges.length} edges, ${atlas.flows.length} flows.`);
      written.forEach((w) => console.log(`Wrote ${relative(process.cwd(), w)}`));
      return 0;
    }
    case 'fetch-traces':
      return runFetchTraces(dir, values);
    case 'validate': {
      const file = args[0];
      if (file) {
        const g = loadGraph();
        const text = readText(resolve(file));
        if (text === undefined) throw new UsageError(`File not found: ${file}`);
        const findings = validateDesign(g, parseProposedDesign(text));
        console.log(describeValidation(findings));
        return findings.some((f) => f.level === 'warning') ? 1 : 0;
      }
      const config = loadConfig(dir);
      if (!config.rules.noCrossTeamCalls && !config.rules.noCycles) {
        throw new UsageError('No rules enabled and no file given. Add `rules:` (noCrossTeamCalls, noCycles) to agentatlas.yaml, or pass a design file: agentatlas validate <file>.');
      }
      const g = new AtlasGraph(buildAtlas(dir, config).atlas);
      const findings = validateAtlas(g, config.rules);
      console.log(describeValidation(findings));
      return findings.some((f) => f.level === 'warning') ? 1 : 0;
    }
    case 'mcp':
      return runStdioServer(dir).then(() => -1);
    default:
      throw new UsageError(`Unknown command "${command}".`);
  }
}

async function runFetchTraces(dir: string, values: {
  source?: string; url?: string; service?: string; 'app-id'?: string; 'api-key'?: string; limit?: string; out?: string;
}): Promise<number> {
  const limit = values.limit ? Number(values.limit) : undefined;
  let otlp: unknown;
  let defaultPath: string;

  if (values.source === 'jaeger') {
    if (!values.url) throw new UsageError('--source jaeger requires --url <jaeger-base-url>');
    if (!values.service) throw new UsageError('--source jaeger requires --service <name>');
    const token = values['api-key'] ?? process.env.JAEGER_TOKEN;
    otlp = await fetchJaegerTraces(values.url, values.service, { limit, token });
    defaultPath = join(dir, 'traces', `${values.service}.jaeger.json`);
  } else if (values.source === 'appinsights') {
    if (!values['app-id']) throw new UsageError('--source appinsights requires --app-id <application-id>');
    const apiKey = values['api-key'] ?? process.env.APPLICATIONINSIGHTS_API_KEY;
    if (!apiKey) throw new UsageError('--source appinsights requires --api-key (or set APPLICATIONINSIGHTS_API_KEY)');
    otlp = await fetchApplicationInsightsTraces(values['app-id'], apiKey, { take: limit });
    defaultPath = join(dir, 'traces', `${values['app-id']}.appinsights.json`);
  } else {
    throw new UsageError('fetch-traces requires --source jaeger or --source appinsights');
  }

  const out = values.out ? resolve(values.out) : defaultPath;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(otlp, null, 2));
  console.log(`Wrote ${relative(process.cwd(), out)}`);
  console.log('Run `agentatlas scan` to fold these traces into the atlas.');
  return 0;
}

class UsageError extends Error {}

Promise.resolve()
  .then(() => main(process.argv.slice(2)))
  .then((code) => { if (code >= 0) process.exitCode = code; })
  .catch((err: unknown) => {
    if (err instanceof UsageError || err instanceof ConfigError) console.error(err.message);
    else if (err instanceof Error && 'code' in err && String((err as any).code).startsWith('ERR_PARSE_ARGS')) console.error(`${err.message}\nRun agentatlas --help for usage.`);
    else console.error(err);
    process.exitCode = 1;
  });
