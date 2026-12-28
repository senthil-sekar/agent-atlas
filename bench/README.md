# Dependency benchmark

Run from the Agent Atlas checkout after `npm ci`. Use fresh clones without
generated files. The benchmark reads the sample repositories without running
their code. Some Helm templates trigger YAML warnings during scanning.

```sh
npm run build
root=$(mktemp -d)
fetch_sample() {
  git init -q "$root/$2" &&
  git -C "$root/$2" fetch --depth=1 "https://github.com/$1/$2.git" "$3" &&
  git -C "$root/$2" checkout -q --detach FETCH_HEAD
}
fetch_sample GoogleCloudPlatform microservices-demo a90a1c8ae12a847ede134c2c2731e7af721cd437
fetch_sample open-telemetry opentelemetry-demo 64e6e8d48ea10d91f2e221d62b727f0c74440ef8
fetch_sample dockersamples example-voting-app 63e9150ca17af4ed05880d4245e486481f73fcb4
node bench/validate.mjs "$root"
ATLAS_INCLUDE_TESTS=1 node bench/validate.mjs "$root"
```

The second run intentionally exits 1 because it includes two extra test links.
For the 0.4.0 baseline, copy this same bench directory into a clean checkout
of 64e8715, install dependencies, build and run the same commands.

## Scope and results

Each task checks the set of unique outgoing target IDs of one service.
A missing target, extra target or unavailable pack fails the scoped run.
The hand-reviewed reference in validate.mjs uses these sources:

- Online Boutique — the eight frontend, six checkoutservice and one
  recommendationservice address settings in kubernetes-manifests, including
  the optional shopping assistant under kustomize/components.
- OpenTelemetry Demo — checkout's eight compose.yaml dependencies plus
  the Kafka producer in src/checkout.
- Voting App — vote, result and worker dependencies in docker-compose.yml.
  The scoped run excludes result/docker-compose.test.yml via scan.exclude.
  Including it adds vote → db and result → redis, legitimate test dependencies
  outside the main deployment.

| Scan | Matches | Missing | Extra | Precision | Recall |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0.4.0 scoped | 13 | 15 | 0 | 100% | 46.4% |
| 0.5.0 scoped | 28 | 0 | 0 | 100% | 100% |
| 0.5.0 including tests | 28 | 0 | 2 | 93.3% | 100% |

These are public demo applications used during development. The figures cover
only these seven services. They do not measure edge kinds, actual traffic,
namespace isolation or performance on unseen repositories.

## Agent pilot

Across seven independent prompts, providing the full SYSTEM.md each time
costs an estimated 11,977 context tokens versus 1,092 for the default packs
(90.9% smaller, four characters per token, excluding instructions). Reusing
one context across questions would change that comparison.

Generate the two checkout prompts with:

```sh
node bench/validate.mjs "$root" checkoutservice full
node bench/validate.mjs "$root" checkoutservice pack
```

Give each prompt to a fresh read-only session with no repository access.
Score exact set equality against the six checkoutservice targets in validate.mjs.
In one paired Codex run (gpt-6.2-astra), both answers matched exactly.
Codex reported 6,734 total tokens with the full map and 4,678 with the pack
(30.5% fewer). These totals include session overhead. This single lookup does
not establish coding speed, correctness on edits or improvement over unaided
repository search. A follow-up should repeat blinded change tasks with and
without Atlas and score passing tests, elapsed time and total tokens.

## Cross-service coding pilot for 1.0

The independent sample was [Docker Wordsmith](https://github.com/dockersamples/wordsmith/tree/23c61bba9a4c163e5011a7072cbdfd07128acec0)
at commit `23c61bba9a4c163e5011a7072cbdfd07128acec0`. Create two clean checkouts at
that revision. Run `agentatlas scan` in one checkout, then give each fresh Codex
session the same task:

> Implement this change in the public Wordsmith demo. Add a canonical GET /action endpoint to the API that returns a random verb from the existing verbs table using the existing response format. Keep GET /verb as a backward-compatible alias. Update the web client to request /words/action. Keep existing noun and adjective behavior. Make only the changes necessary in this checkout. If SYSTEM.md exists, read it before starting. Do not download dependencies or use external services.

From the AgentAtlas repository, run `node bench/check-wordsmith.mjs <checkout>`
on both completed checkouts. The evaluator checks the Java route declarations
and executes the browser controller with a stub HTTP client. A live Java and
PostgreSQL integration run remains outside this pilot.

Both sessions produced identical Java and JavaScript patches and passed the
evaluator. The scanner found three nodes and zero links. Wordsmith's two main
connections are hard-coded in the Go dispatcher and JDBC URL, so the generated
map gave the assisted session a service inventory. Codex reported 96,916 input
tokens in the baseline and 135,545 with Atlas, including cached inputs. The
assisted run used more input tokens in this pair. Repeat across more tasks and
repositories before drawing conclusions about productivity.
