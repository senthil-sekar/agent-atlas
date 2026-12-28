# Compatibility in AgentAtlas 1.x

AgentAtlas uses semantic versioning for the public interfaces below. Throughout
1.x, existing valid version-1 configuration and atlas files remain readable.
New features may add optional fields, commands, and MCP tools. Consumers should
allow additional fields and tool names.

| Interface | What stays compatible in 1.x |
| --- | --- |
| `agentatlas.yaml` | Version-1 fields, accepted values, and documented defaults. |
| `.agentatlas/atlas.yaml` | Version-1 top-level fields, node and edge fields and their meanings, and the direction of dependency edges. |
| CLI | Documented commands and flags, generated file locations, and exit status conventions. |
| MCP | Published tool names, existing argument names and types, accepted argument values, text result blocks, error signaling, and resource URIs. |
| TypeScript | The exports of `@senthil-sekar/agentatlas` and their public signatures. |

For automation, the CLI convention is zero on success and nonzero on failure.
`check` returns 1 for drift or a missing atlas. `validate` returns 1 for findings
that fail validation or a usage error. `compare-traces` returns 1 when there is
no trace data or traces show an undeclared connection. `review` returns zero
when it successfully writes a report, including when changes are found.

Scanner results can evolve as discovery improves. When upgrading, run
`agentatlas scan` and review changes before committing regenerated output. Use
the atlas YAML for structured data. The prose and layout of SYSTEM.md,
terminal output, and MCP text can evolve.

See the [architecture guide](architecture.md) for commands and configuration.
