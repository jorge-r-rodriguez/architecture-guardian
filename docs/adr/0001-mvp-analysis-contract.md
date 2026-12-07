# ADR 0001 · MVP analysis contract

Status — Accepted for 0.1.0. Stage 2.1 implements the first executable audit and `ARCH-001`. Cycle detection is planned.

## Context

Maintainers need a local, repeatable way to verify TypeScript dependency rules and find the source of a violation. Callers need an unambiguous distinction between a completed audit and an analysis that cannot support a reliable verdict.

## Decision

### Input and resolution

The CLI accepts an authorized local repository root, TypeScript project configuration, and validated JSON policy configuration. A scan covers the selected TypeScript sources using the relevant compiler options for each importing file. Use the TypeScript Compiler API to parse source and resolve modules, including configuration such as aliases and project references where applicable.

The file-level graph uses files inside the scan scope as nodes and resolved source dependencies as directed edges. Keep the original module specifier and source location. Represent external dependencies and unresolved imports explicitly so validation can distinguish them from resolved internal edges. Report unresolved imports with their specifier and evidence.

Distinguish type and value dependencies. Record explicit type-only imports, reexports, and literal TypeScript `import("…")` type queries as type dependencies. Ordinary imports and reexports are value dependencies regardless of how consumers later use their bindings. Preserve both kinds for mixed declarations. Side-effect imports are value dependencies.

Stage 2.1 scans `.ts`, `.tsx`, `.mts`, and `.cts` files selected by TypeScript configuration and supported internal imports. It handles JSON configuration inheritance and project references. It reports overlapping source membership across selected projects as incomplete. Source discovery excludes `.git`, `.nx`, `node_modules`, `dist`, `build`, `out-tsc`, and `coverage`. Module resolution may inspect dependency metadata already present in an in-root `node_modules`. Resolved dependencies in that directory and Node.js built-ins are external edges.

Dynamic imports, direct CommonJS `require` calls, `require.resolve`, external TypeScript import assignments, and triple-slash path/type references are unsupported. When recognized, these forms produce blocking diagnostics. Runtime indirection such as aliased loaders, computed loaders, and generated code falls outside this static analysis profile. A complete report is a verdict for the supported static graph. Stage 2.1 conservatively treats each unresolved static dependency and each unsupported recognized form as blocking.

### Policy evaluation

Validate the JSON policy configuration before evaluation. Version `1` accepts a non-empty `rules` array. Every item has `id` equal to `ARCH-001` and two forward-slash relative patterns, `from` and `to`. Each pattern is case-sensitive and matches the entire path. Literal segments match themselves, `*` matches one segment, and `**` matches zero or more segments. Absolute patterns, dot and parent segments, and partial-segment wildcards are invalid.

A matching internal type or value dependency produces a blocking `ARCH-001` finding. Overlapping restrictions produce a single finding per edge and dependency kind. Cycle detection remains part of the 0.1.0 contract and will report a reproducible chain with evidence for each edge.

### Evidence and output

Use repository-relative paths with forward slashes and one-based line and column numbers. Preserve the relevant location for each finding or diagnostic and include the rule identifier or diagnostic code and an actionable message. Include evidence for every edge cited in a cycle.

JSON output carries an explicit schema version, completion status, findings, and diagnostics. The initial JSON schema version is `1`. Its version is independent of the product version. For the same inputs and filesystem semantics, sort findings and diagnostics by source path, line, column, identifier, and relevant target or specifier, with stable tie-breaking. Use a locale-independent ordering. When structured output is requested, keep stdout available for the JSON report and send operational messages to stderr.

| Exit code | Meaning                                                                                   |
| --------- | ----------------------------------------------------------------------------------------- |
| `0`       | Analysis completed without blocking violations.                                           |
| `1`       | Analysis completed with at least one blocking violation.                                  |
| `2`       | Configuration or execution error, or incomplete analysis that prevents a reliable result. |

An unreadable required file, invalid required configuration, or unresolved dependency that prevents evaluating a required rule makes the result incomplete. A diagnostic may accompany a completed run only when the required policies can still be evaluated reliably. If a partial report can be emitted, mark it as incomplete and include the reasons. Exit code `2` takes precedence over findings already collected. Incomplete analysis must never silently pass the audit.

### Target repository safety

Treat the target repository as untrusted data. Do not execute its source, scripts, plugins, or JavaScript configuration, install its dependencies, modify its files, or send code to external services. Do not follow symlinks that resolve outside the authorized root. Enforce the boundary when reading files through the compiler host as well as through the scanner. Report blocked reads and apply the completeness rule when they prevent a reliable audit.

## Consequences

File-level evidence gives reviewers a direct route to the import that caused a finding. Keeping the compiler behind an adapter gives policy tests a small, deterministic input. The fail-closed exit code can stop a CI job when its repository configuration prevents a reliable verdict. Release tests must cover that case alongside clean and violating runs.

See [Architecture](../ARCHITECTURE.md) for the approved dependency direction and [Roadmap](../ROADMAP.md) for the delivery criteria.
