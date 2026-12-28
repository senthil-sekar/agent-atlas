# Roadmap

## 0.1 (shipped)
- Scanners: .NET, Java, Go, Python, Node.js (incl. React/Vue/Angular/Svelte SPAs), Docker Compose, OpenAPI, Bicep, OpenTelemetry (OTLP JSON)
- Outputs: `SYSTEM.md`, `.agentatlas/atlas.yaml`, Mermaid diagrams
- MCP server with 9 read-only tools and 2 resources
- Drift check for CI
- Claude Code plugin

## 0.2 — edges, not just nodes (shipped)

A service inventory is not a map. The value of the atlas is in its edges: which
service calls which, who consumes a message, what breaks downstream.

- **Configuration as a first-class source.** `interpretSettings` is the shared spine
  every scanner feeds, with key normalization so environment-variable style
  (`QUOTE_API_URL`, `ConnectionStrings__Quote`) and nested config reach the same
  heuristics: a `.env` scanner serving every language, Spring `application.yml`/
  `.properties` (profile variants, `spring.cloud.stream` bindings), and connection
  strings recognized by shape wherever they appear.
- **Edges from infrastructure.** Container Apps `env:`, App Service `appSettings`,
  and `connectionStrings` in Bicep; a Kubernetes/Helm scanner (Deployments, Services,
  Ingress, ConfigMaps, `image:` links to code projects).
- **Routes without a spec.** Endpoints read from Spring, ASP.NET, FastAPI/Flask,
  Express/Nest, and Gin/Echo/chi source, so services without an OpenAPI document
  still publish their contracts and route changes show up in `agentatlas check`.

## 0.3 — sharper answers for agents (shipped)

- **Token-aware context packs.** `agentatlas pack <id>` and the `pack_context` MCP
  tool produce the smallest map an agent needs for a task — direct dependencies and
  callers always included, transitive impact/dependencies and full flow detail added
  and trimmed by priority under a token budget.
- **Ownership from CODEOWNERS.** The `codeowners` scanner attributes each service so
  `impact` and `get_service` can say who to tell. A manual `owner` still wins.
- **`agentatlas doctor`.** Reports what scanners could not resolve — stores guessed
  from a dependency but never named, compute nodes with no edges at all, external
  systems with no real description — with a paste-ready fix for each.
- **Contract info on edges.** `otel` records the callee's own endpoint on `calls`
  edges from real traffic, and a topic's message type on `publishes`/`consumes`
  edges when unambiguous.
- **AsyncAPI**, mirroring `openapi`: a topic or queue's `messages` catalog (v2 and v3).
- **Terraform**, mirroring `bicep`: the same resource families for `azurerm_*` and
  `aws_*` types, with `environment`/`app_settings`/`env` blocks becoming edges the
  same way.

## Later (shipped this round)

- **Multi-repo atlases** (shipped): `agentatlas merge` combines several repos'
  committed atlases into one system view, reusing the same canonicalize/merge/cleanup
  pass a single scan applies. A shared id across repos is one node — right for a
  resource genuinely shared, wrong for a coincidence; `config.aliases` unifies two
  different ids for the same real thing, but can't un-merge an identical id that
  turns out to mean different things (fix that at the source, before committing).
- **Trace sources beyond files** (shipped, as a CLI action, not a scanner):
  `agentatlas fetch-traces --source jaeger` and `--source appinsights` write OTLP
  JSON that `otel` then reads. This is deliberately **not** a scanner — scanners stay
  read-only and network-free (see CONTRIBUTING.md) so `agentatlas scan` stays
  deterministic; fetching is a separate, explicit step, same as committing a trace
  file today. Best-effort: Jaeger conversion assumes OpenTelemetry semantic-convention
  attributes; Application Insights' free-text dependency `type` is mapped to the same
  vocabulary `otel` understands, falling back to a plain call for an unrecognized type.
- **Draftsman integration** (shipped, rescoped): investigated Draftsman directly —
  it's a Claude Code plugin that produces Markdown design docs with Mermaid diagrams
  (`design.md`), not a machine schema, and its own docs already describe the read
  direction (`surveyor` starts from `SYSTEM.md`/`atlas.yaml`). There's nothing
  structured on Draftsman's side to validate against, so the other direction is
  `agentatlas validate` / the `validate_design` MCP tool: best-effort Mermaid
  flowchart parsing (works against Draftsman's real `examples/fnol-intake/design.md`,
  and against AgentAtlas's own `render_diagram` output) plus a structured
  `{nodes, edges}` fragment path for tools that do emit one. Checks broken
  references, an id reused for something else, edges crossing team ownership, and
  cycles a design would introduce.
- **Contract-aware impact analysis** (shipped): `agentatlas impact <id> --contract
  "POST /v1/quotes"` and the `impact_of_change` MCP tool's `contract` parameter scope
  direct dependents to the ones with recorded evidence of using that endpoint or
  message type. Honest about what the graph doesn't know: a direct dependent is only
  ruled out when an edge confirms a *different* contract; one with no contract info
  at all is kept as "possibly affected" rather than silently dropped. Beyond the
  direct callers, impact continues as the normal unscoped transitive walk — a static
  graph can't trace one specific contract through further hops of business logic.
- **Workspace-wide scanning** (shipped): `agentatlas workspace <dir>` discovers
  repos checked out as sibling folders under one workspace directory (a `.git`
  checkout, or an existing `agentatlas.yaml`/`.agentatlas/atlas.yaml`) and merges
  them in one step, the same rules as `merge`. A repo with a committed atlas uses
  it as-is; one that hasn't been scanned yet is scanned in memory on the spot, so
  building the combined picture doesn't require every repo to commit first.
- **Terraform coverage for Google Cloud** (shipped): the `terraform` scanner now
  recognizes `google_*` resource types the same way it already does `azurerm_*`/
  `aws_*`: Cloud Run and Cloud Functions, API Gateway, Cloud SQL (engine mapped from
  `database_version`), Spanner, Firestore, Bigtable, Memorystore for Redis, Pub/Sub
  topics, and Cloud Storage. Cloud Functions' `environment_variables` map is read
  into edges the same way `app_settings`/`env` already are.
- **Gate PRs on your own service-boundary rules** (shipped, rescoped): rather than a
  design fragment committed once and checked ad hoc, `agentatlas validate` with no
  file now checks the real, current atlas itself against a `rules:` section in
  `agentatlas.yaml` (`noCrossTeamCalls`, `noCycles`; both opt-in, off by default) and
  exits 1 on a violation — wired into CI next to `check`, this is what actually gates
  a PR on a team's rules, catching a violation the moment it lands rather than only
  when someone remembers to re-run an ad hoc check against a point-in-time design doc.

## After 0.3

- **Compare the map with traces** (shipped): `agentatlas compare-traces` checks what
  code, config, and IaC declare against what traces show. A connection seen in traces
  but declared nowhere fails the command; a declared connection the traces never show
  is only reported, since missing traffic in a sample is weak evidence. Run on a
  schedule after `fetch-traces`, it keeps the map honest about production, which the
  in-PR `check` can't see.

## 0.5 — validation (shipped)

- [Reproducible dependency benchmark](../bench/README.md) across three public demos.
- Kubernetes service:port address discovery and stable names for workloads exposed through multiple Services.
- Paired context-size and answer accuracy pilot.

## 0.6 — developer experience (shipped)

- Explore incoming and outgoing links in an offline architecture viewer.
- Compare pull request revisions and identify upstream nodes to review.
- Register the MCP server with Codex or Claude Code from the CLI.

## 1.0 — stable public interfaces

- Document the [compatibility promise](compatibility.md) and check the CLI and MCP contracts in CI.
- Verify PR comment creation and updates with the documented workflow.
- Run a [paired cross-service coding pilot](../bench/README.md#cross-service-coding-pilot-for-10) on Docker Wordsmith.

## Next

Repeat the coding trials across more repositories and improve dependency discovery for hard-coded connections.
