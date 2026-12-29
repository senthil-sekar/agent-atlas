# Changelog

## 1.0.1 — 2026-12-29

- Updated Hono and Vite to address dependency advisories.
- Restricted scanner input to regular project files, skipped symbolic links in scan inputs, and rejected symbolic links at generated output paths.
- Restored YAML alias limits and bounded configuration traversal.

## 1.0.0 — 2026-12-28

- Defined the 1.x compatibility promise for atlas files, configuration, the CLI, MCP, and package exports.
- Added CLI and MCP compatibility checks to CI and recorded a cross-service coding pilot.
- Updated the Claude Code plugin and PR workflow example to use the 1.0 release.

## 0.6.0 — 2026-12-28

- Added an offline architecture viewer with searchable nodes and clickable dependency links.
- Added a Markdown architecture review comparing two revisions, with a GitHub Actions example for pull request comments.
- Added MCP registration for Codex and Claude Code through the setup command.

## 0.5.0 — 2026-12-20

- Kubernetes now recognizes bare service:port values in ADDR and ADDRESS settings when the target Service is declared. A secondary Service no longer renames a workload with its own matching Service.
- Added a reproducible dependency benchmark and a paired Codex lookup trial. See bench/README.md for scope, exclusions and results.
- Updated the Claude Code plugin commands to use the 0.5 package line.

## 0.4.0 — 2026-12-03

### Compare the map with traces
- New `agentatlas compare-traces` command: compares what code, config, and IaC declare with what traces show, using the sources each connection already records. It lists connections seen in traces but declared nowhere (exit 1) and declared connections from traced services that the traces never show (reported only). The README includes a weekly GitHub Actions job that fetches fresh traces and runs it

### Docs and plugin
- The README intro now says accurately what AI coding agents see: they can search a whole codebase, but only the folders they are given, and they rebuild the picture of how services connect in every session
- The README shows a project card image
- The Claude Code plugin now runs `@senthil-sekar/agentatlas@0.4`

## 0.3.1 — 2026-12-01

### Fixes
- `agentatlas --version` and the MCP server now report the real package version. They read a hardcoded `0.1.0`, so 0.3.0 identified itself as 0.1.0
- The Claude Code plugin's MCP server now launches `@senthil-sekar/agentatlas@0.3`. It still pointed at the unpublished unscoped `agentatlas@0.1`, so it could not start
- Update the transitive `cross-spawn` dependency (7.0.6 → 7.1.2) to clear GHSA-ghv9-86vm-4v8m, a Windows command-injection advisory. AgentAtlas only uses the MCP SDK's stdio server transport, which doesn't spawn processes, so it was not reachable from this package

### Packaging
- The package is published as `@senthil-sekar/agentatlas` (the unscoped name was never published); install and `npx` examples are updated. The `agentatlas` command name is unchanged
- The README shows npm version, publish, and CI status badges

## 0.3.0 — 2026-11-06

### Gate PRs on your own service-boundary rules
- New `rules:` section in `agentatlas.yaml` (`noCrossTeamCalls`, `noCycles`; both off by default) and `agentatlas validate` with no file argument: instead of checking a one-off proposed design, it checks the real, current atlas against these opted-in rules and exits 1 on a violation — so it can gate CI the same way `check` does for drift, rather than only being run ad hoc against a design doc

### Terraform coverage for Google Cloud
- The `terraform` scanner now recognizes `google_*` resource types, mirroring its existing `azurerm_*`/`aws_*` coverage: Cloud Run and Cloud Functions (compute), API Gateway, Cloud SQL (with `database_version` mapped to the matching Cloud SQL engine, same pattern as `aws_db_instance`'s `engine`), Spanner, Firestore, Bigtable, Memorystore for Redis, Pub/Sub topics, and Cloud Storage buckets. Cloud Functions' `environment_variables = { ... }` map is now also read into edges, alongside the existing `variables`/`app_settings`/`env` forms

### Workspace-wide scanning
- New `agentatlas workspace <dir>` command: discovers repos checked out as sibling folders under `<dir>` (a `.git` checkout, or an existing `agentatlas.yaml`/`.agentatlas/atlas.yaml`) and merges them into one system view in a single step, same rules as `merge`. A repo with a committed atlas uses it as-is; one that hasn't been scanned yet is scanned in memory on the spot, so the combined map doesn't require every repo to commit first

### Contract-aware impact analysis
- `agentatlas impact <id> --contract "POST /v1/quotes"` and the `impact_of_change` MCP tool's new `contract` parameter scope direct dependents to the ones with recorded evidence of using that endpoint or message type. A direct dependent is only ruled out when an edge confirms a *different* contract; one with no contract info at all is kept as "possibly affected" rather than silently dropped, since the graph can't rule it out. Dependents beyond the direct callers continue as the normal unscoped transitive walk

### Contracts, multi-repo, and design validation
- `AtlasEdge` gains `endpoints` (which route of the target a `calls` edge hits) and `messageTypes` (which message a `publishes`/`consumes` edge carries). `otel` sources both from real traffic; a topic's message type auto-attaches to its edges when unambiguous
- New `asyncapi` scanner: a topic or queue's `messages` catalog (AsyncAPI v2 and v3), mirroring `openapi`'s endpoints
- New `terraform` scanner: the same resource families as `bicep` for `azurerm_*` and `aws_*` types, with `environment`/`app_settings`/`env` blocks becoming edges the same way
- New `agentatlas merge <dir...>` command: combines several repos' committed atlases into one system view, reusing the single-scan merge/cleanup rules
- New `agentatlas fetch-traces` command (never a scanner — scanners stay network-free): pulls traces from a Jaeger Query API or an Application Insights workspace and writes OTLP JSON for `otel` to read
- New `agentatlas validate <file>` command and `validate_design` MCP tool: checks a proposed design — a Mermaid flowchart or a `{nodes, edges}` fragment — against the live atlas for broken references, an id reused for something else, edges crossing team ownership, and cycles the design would introduce

### Sharper answers for agents
- New `agentatlas pack <id>` command and `pack_context` MCP tool: the smallest map an agent needs before changing one node, trimmed to a token budget by dropping the least important section first (full flow detail, then transitive dependencies, then transitive impact), never the node's own direct dependencies and callers
- New `codeowners` scanner: attributes each service's `owner` from `.github/CODEOWNERS` (or `CODEOWNERS`, `docs/CODEOWNERS`), so `impact` and `get_service` can say who to tell. A manual `owner` in `agentatlas.yaml` still wins
- New `agentatlas doctor` command: reports stores guessed from a dependency but never named by configuration, compute nodes with no edges at all, and external systems with no real description — each with a paste-ready `agentatlas.yaml` fix

### Edges, not just nodes
- Configuration is now a first-class source of edges. `interpretSettings` normalizes environment-variable keys (`QUOTE_API_URL`, `ConnectionStrings__Quote`), recognizes connection strings and DSNs wherever they appear, and decides messaging direction from the key and the service's role
- New `env` scanner: `.env` files name stores, service URLs, topics, and queues for every language
- The `java` scanner reads `application.yml`/`.properties`, including profile documents, `${PLACEHOLDER:default}` resolution, Spring Cloud Stream bindings, and Redis hosts
- The `bicep` scanner emits edges from Container Apps `env:`, App Service `appSettings`, and `connectionStrings`, resolving `${resource.properties…}` references to the resource they name
- New `k8s` scanner: Deployments, StatefulSets, DaemonSets, Jobs, and CronJobs with `env`/`envFrom`; Services resolve to the workload they select; Ingress backends become gateway edges; Helm templates render best-effort from `values.yaml`
- New `routes` scanner: endpoints read from Spring, ASP.NET, FastAPI/Flask, Express/Nest, and Gin/Echo/chi source, so services without an OpenAPI document still publish their contracts
- A store inferred from a package (`quote-api-redis`) is now dropped once configuration names the real one
- Scanners: Java (Maven/Gradle, Spring Boot/Micronaut/Quarkus), Go (`go.mod` + `package main` directories, Gin/Echo/Fiber/chi/gorilla/gRPC), Python (`pyproject.toml`/`requirements.txt`, Django/Flask/FastAPI/Tornado/aiohttp/Starlette)
- `node` scanner now recognizes plain React, Vue, Angular, and Svelte SPAs as frontend nodes, not just meta-frameworks
- Default excludes cover Java/Go/Python build and dependency directories (`target`, `vendor`, `.venv`, `venv`, `__pycache__`, `build`, `.gradle`, `site-packages`)

## 0.1.0 — 2026-09-16

First release.

- Scanners: .NET, Node.js, Docker Compose, OpenAPI, Bicep, OpenTelemetry traces
- Graph merge with source tracking, aliases, prefix stripping, ignore list, and manual overlay
- Outputs: `SYSTEM.md`, `.agentatlas/atlas.yaml`, Mermaid topology and sequence diagrams
- CLI: `init`, `scan`, `check`, `summary`, `show`, `deps`, `callers`, `impact`, `path`, `flow`, `diagram`, `mcp`
- MCP server: 9 read-only tools, 2 resources, hot reload of the committed atlas
- Claude Code plugin with the MCP server, a `system-map` skill, and `/agentatlas:map`
- Example: quote-to-bind (auto insurance)
