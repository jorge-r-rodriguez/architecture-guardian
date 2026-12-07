# Architecture

The repository is an Nx Minimal workspace managed with Bun. It uses Node.js 22, TypeScript Project References, and the `packages/*` workspace layout. The first functional slice implements the two packages below.

## Package and layer boundaries

| Location                               | Responsibility                                                                                            | Dependencies                                                                                                           |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `packages/analyzer/src/domain`         | File-level graph, dependency kinds, policy evaluation, and finding evidence                               | Domain types and pure logic. Excludes frameworks, TypeScript Compiler API, Nx, Bun, filesystem APIs, and AI providers. |
| `packages/analyzer/src/application`    | Orchestrate the scan, evaluate policies, and determine whether the analysis is complete                   | Domain and application-owned ports for reading and resolving project data                                              |
| `packages/analyzer/src/infrastructure` | Read allowed local files and resolve modules with the TypeScript Compiler API                             | Application ports, domain data types, and platform or compiler APIs                                                    |
| `packages/cli`                         | Compose the analyzer and adapters, validate user inputs, serialize results, and set the Node.js exit code | Public analyzer entry points and Node.js APIs                                                                          |

```text
cli (composition root) --> application --> domain
        |                       ^
        +--> infrastructure ---+ (implements application ports)
```

The application owns the ports it needs. Infrastructure implements them and maps TypeScript compiler objects to plain data before passing results inward. The CLI supplies the concrete implementations. Keep rule evaluation independent of I/O so that graph and policy tests can run in memory. Add abstractions at the points where behavior crosses a dependency boundary.

## Target repository boundary

Treat target source files, JSON, configuration, package metadata, symlinks, and other paths as untrusted data.

- Use the authorized root as the boundary for target repository reads. The current reader rejects symbolic links and Windows junctions encountered along paths it needs, including links inside the root.
- Apply the boundary to filesystem operations made through the TypeScript host as well as direct analyzer reads. Treat configuration or resolution that needs blocked reads as a diagnostic and apply the completeness rules in the contract.
- Parse source and supported configuration as data. Never execute target code or JavaScript configuration, load target plugins, run target commands, or install target dependencies.
- Keep target files read-only. Do not send code to external services.

Scan a stable checkout. The filesystem checks apply to paths observed during the scan. The CLI provides no operating-system sandbox for a concurrent process that replaces directories while the scan is running.

## Verification

Nx infers build and typecheck from the package TypeScript configurations. Its test targets use Node's built-in runner against emitted JavaScript. The `boundaries` target checks source imports with a TypeScript AST and enforces the table above. The [MVP analysis contract](adr/0001-mvp-analysis-contract.md) describes the scanner's observable behavior.
