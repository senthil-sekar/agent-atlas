# Contributing

## Setup

```bash
npm install
npm run build
npm test
```

## Adding a scanner

1. Create `src/scanners/<name>.ts` exporting a `Scanner` that returns `{ nodes, edges, flows }`.
2. Scanners must be deterministic and read-only. Don't execute project code or call the network.
3. Emit ids with `normalizeId`; the build step applies `stripPrefixes`, aliases, and merging.
4. Register it in `SCANNERS` in `src/build.ts`, in `SCANNER_NAMES` in `src/config.ts`, and in `SOURCES` in `src/model.ts`. Code scanners go first so later scanners can attach to their nodes.
5. Add tests in `test/scanners.test.ts` (or `test/edges.test.ts` for config- and route-derived edges) using the `project()` helper.

## Turning configuration into edges

Anything that reads key/value configuration should hand it to `interpretSettings` in
`src/scanners/settings.ts` rather than matching connection strings itself. Pass keys through
`normalizeEnvKey` first so environment-variable style reaches the same heuristics. Scanners that
attach to a service's folder (`env`, `routes`) use `ownerOf` from `src/scanners/types.ts`.

A store guessed from a dependency rather than named by configuration is tagged `inferred`. The build
drops it once a real store of the same kind and technology is found, so guesses never outlive facts.

## Contract info: endpoints and message types

`AtlasEdge.endpoints` (which route of the target a `calls` edge hits) and `AtlasEdge.messageTypes`
(which message a `publishes`/`consumes` edge carries) are additive evidence, not something every
scanner needs to fill in. Today `otel` sources both from real traffic, and `assemble()` auto-attaches
a topic's message type to its edges when the topic's `messages` catalog (from `asyncapi`) is
unambiguous. Don't guess a specific endpoint or message type from static analysis alone — a call
site rarely proves which of a target's several endpoints it hits.

## Talking to a live backend (never from a scanner)

Scanners are read-only and network-free on purpose (see above), so anything that fetches from a live
service — `src/traces/jaeger.ts`, `src/traces/appinsights.ts` — is a separate CLI action
(`fetch-traces`) that writes a file a scanner then reads, never a scanner itself. Keep the network
call and the pure conversion-to-OTLP-JSON in separate functions; the converter should be trivially
unit-testable with a dependency-injected `fetchImpl`, with no real network access required to test it.

## Changing the example

The example's generated files are committed and checked by the tests. After changing anything in `examples/quote-to-bind`, run `npm run build && npm run example` and commit the regenerated files.

If the topology diagram itself changed, also regenerate `docs/images/quote-to-bind-topology.svg` — the static image the [architecture guide](docs/architecture.md#example) embeds so it renders in contexts that don't support live Mermaid (the GitHub mobile app, for one). Render the exact `flowchart` block from the regenerated `SYSTEM.md` with any Mermaid renderer (mermaid.js in a headless browser, the Mermaid Live Editor, `mmdc`) and overwrite that file; this project takes no dependency on a renderer, so there's no npm script for it.

## Output stability

`atlas.yaml` is committed by users, so keep its ordering deterministic and avoid gratuitous format changes. Diffs should reflect real topology changes.

## Releasing

1. Bump `version` in `package.json`.
2. In `CHANGELOG.md`, rename `## Unreleased` to `## <version> — <date>` (or add that heading if the last release left nothing pending).
3. Commit, merge to `main`, then create a GitHub Release with tag `v<version>` (matching `package.json` exactly) — publishing the release is what triggers `.github/workflows/publish.yml`.

That workflow re-runs typecheck, tests, the build, and the example drift check before publishing, then runs `npm publish --provenance --access public`. It authenticates with npm **trusted publishing** (OIDC), so there is no `NPM_TOKEN` or any other stored secret: the package's Settings → Trusted Publisher on npmjs.com names this repo (`senthil-sekar/agent-atlas`) and the workflow file (`publish.yml`), and npm accepts only publishes that GitHub Actions makes from that workflow. It also refuses to publish if the release tag doesn't match `package.json`'s version, so a release can't accidentally publish the wrong version.

If the npm account requires staged publishing, the new version waits for approval with 2FA (`npm stage approve <stage-id>`, or the Staged Packages tab on npmjs.com) before it goes live.
