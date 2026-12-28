# AgentAtlas

[![npm version](https://img.shields.io/npm/v/@senthil-sekar/agentatlas?logo=npm&label=npm)](https://www.npmjs.com/package/@senthil-sekar/agentatlas)
[![Publish to npm](https://github.com/senthil-sekar/agent-atlas/actions/workflows/publish.yml/badge.svg)](https://github.com/senthil-sekar/agent-atlas/actions/workflows/publish.yml)
[![CI](https://github.com/senthil-sekar/agent-atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/senthil-sekar/agent-atlas/actions/workflows/ci.yml)

**AgentAtlas maps how your services connect and gives coding agents the context they need for cross-service changes.**

<img src="docs/images/agentatlas-card.png" alt="AgentAtlas: give your AI agents a map of your system. A change to POST /v1/premiums on rating-engine can break quote-api, gateway, and apim." width="880">

AgentAtlas scans application code, configuration, infrastructure, API specs, and OpenTelemetry exports. It maps services, dependencies, and request flows so you can see what calls a service, what it depends on, and what a change could affect.

- **`SYSTEM.md`** gives people and agents a readable map with a topology diagram.
- **`.agentatlas/atlas.yaml`** holds the graph for tools and CI.
- **An MCP server** lets coding agents query dependencies, flows, and downstream impact.

## Quick start

With Node.js 20 or later, run these commands from the repository you want to map.

```sh
npx @senthil-sekar/agentatlas init
npx @senthil-sekar/agentatlas scan
```

Open the generated `SYSTEM.md`. Commit it alongside `agentatlas.yaml` and `.agentatlas/atlas.yaml`, then use `agentatlas check` in CI to catch drift.

## Documentation

- [Architecture and reference](docs/architecture.md) covers scanners, agent setup, CLI commands, configuration, CI, and traces.
- [Compatibility](docs/compatibility.md) describes the public interfaces supported in 1.x.
- [Example system map](examples/quote-to-bind/SYSTEM.md) shows the generated output for a small insurance system.
- [Roadmap](docs/roadmap.md) · [Benchmark](bench/README.md) · [Contributing](CONTRIBUTING.md)

## License

[MIT](LICENSE)
