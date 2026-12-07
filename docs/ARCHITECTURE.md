# Architecture

The repository is an Nx Minimal workspace managed with Bun. It uses Node.js 22, TypeScript Project References, and the `packages/*` workspace layout.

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

The domain evaluates both rules over the same file graph. `ARCH-002` indexes eligible edges by origin for iterative Tarjan and keeps references to their original evidence. See [ADR 0002](adr/0002-circular-dependency-detection.md).

## Target repository boundary

Treat target source files, JSON, configuration, package metadata, symlinks, and other paths as untrusted data.

- Use the authorized root as the boundary for target repository reads. The current reader rejects symbolic links and Windows junctions encountered along paths it needs, including links inside the root.
- Apply the boundary to filesystem operations made through the TypeScript host as well as direct analyzer reads. Treat configuration or resolution that needs blocked reads as a diagnostic and apply the completeness rules in the contract.
- Parse source and supported configuration as data. Never execute target code or JavaScript configuration, load target plugins, run target commands, or install target dependencies.
- Keep target files read-only. Do not send code to external services.

Scan a stable checkout. The filesystem checks apply to paths observed during the scan. The CLI provides no operating-system sandbox for a concurrent process that replaces directories while the scan is running.

## TypeScript adapter compatibility

The adapter pins TypeScript to `6.0.3`. Compiler details stay at the infrastructure boundary and yield plain graph data and diagnostics. Three accesses in `typescript-reader.ts` rely on compiler internals that may change without a public compatibility guarantee.

| Internal API                    | Current use                                                                                                               | Public alternative to evaluate                                                                                                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `matchFiles`                    | Apply TypeScript include/exclude semantics using the guarded filesystem enumeration callback.                             | Supply a maintained, guarded matcher through the public `ParseConfigHost.readDirectory` callback. The public `ts.sys.readDirectory` uses the real filesystem and would need equivalent containment guarantees. |
| `CompilerOptions.pathsBasePath` | Find the base of inherited `paths` when `baseUrl` is absent, so even unused alias targets can be checked for containment. | Track which guarded JSON config declares the effective `paths`, then validate those paths while continuing to let public `resolveModuleName` resolve imports.                                                  |
| `SourceFile.parseDiagnostics`   | Preserve syntax diagnostics from the parsed source without building a compiler program for the entire target.             | Use public `Program.getSyntacticDiagnostics` with a guarded compiler host, then verify its source reads, diagnostics and cost.                                                                                 |

Keep these accesses in the reader until a compiler upgrade justifies a dedicated compatibility layer or replacement. Before changing the pin, test include/exclude matching and project references, inherited aliases declared in a different directory without `baseUrl`, blocked outside-root paths and symlinks, syntax diagnostics, edge kinds, and deterministic evidence on Windows and Linux. [TypeScript Compiler API guide](https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API)

The analyzer also cannot reliably infer dependencies hidden behind aliased or computed loaders, generated code or execution-time inputs. The direct unsupported forms it recognizes produce blocking diagnostics. A report marked complete covers the supported static graph, so hidden edges can leave cycles undetected.

## Verification

Nx infers build and typecheck from the package TypeScript configurations. Its test targets use Node's built-in runner against emitted JavaScript. The `boundaries` target checks source imports with a TypeScript AST and enforces the table above. The [MVP analysis contract](adr/0001-mvp-analysis-contract.md) describes the scanner's observable behavior.

The [Angular/Nx fixture](ANGULAR_NX.md) validates inherited aliases, cross-project evidence and external-package classification using the existing TypeScript adapter. Its preparation script materializes the Nx project manifests in a temporary workspace.
