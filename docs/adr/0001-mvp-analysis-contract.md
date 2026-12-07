# ADR 0001 · MVP analysis contract

Status — Accepted for 0.1.0 design. Implementation is pending.

## Context

Maintainers need a local, repeatable way to verify TypeScript dependency rules and find the source of a violation. Callers need an unambiguous distinction between a completed audit and an analysis that cannot support a reliable verdict.

## Decision

### Input and resolution

The CLI accepts an authorized local repository root, TypeScript project configuration, and validated JSON policy configuration. A scan covers the selected TypeScript sources using the relevant compiler options for each importing file. Use the TypeScript Compiler API to parse source and resolve modules, including configuration such as aliases and project references where applicable.

The file-level graph uses files inside the scan scope as nodes and resolved source dependencies as directed edges. Keep the original module specifier and source location. Represent external dependencies and unresolved imports explicitly so validation can distinguish them from resolved internal edges. Report unresolved imports with their specifier and evidence.

Distinguish type and value dependencies. Record type-only imports and reexports as type dependencies and retain value dependencies for value-bearing statements. Preserve both kinds when a declaration references both. Imports used only for side effects are value dependencies. The exact support for other forms, such as dynamic imports and CommonJS calls, must be specified and tested before release. If an unsupported form can affect a required rule, apply the incomplete-analysis behavior.

### Policy evaluation

Validate the JSON policy configuration before evaluation. The initial rule set detects forbidden dependencies and circular dependencies. A forbidden dependency finding identifies the offending edge. A cycle finding provides a reproducible chain of edges, each with source evidence. Record edge kinds so that policies can define how type and value dependencies participate in the checks.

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
