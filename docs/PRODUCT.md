# Product

Architecture Guardian is an open-source project for checking whether software changes follow an organization's architectural rules. It is intended for maintainers reviewing code written by people and coding agents and for teams that want the same check in local development and CI.

## Status

The analyzer and Node.js CLI scan TypeScript projects, resolve static imports and reexports, and report forbidden file dependencies under `ARCH-001` and circular dependency groups under `ARCH-002`. Automated tests cover those rules in a representative Angular/Nx layout, including partial scans and preservation of the target files. See the [fixture and its compatibility limits](ANGULAR_NX.md).

## MVP 0.1.0

- Scan a local TypeScript repository and resolve imports with the TypeScript Compiler API. Use Angular and Nx workspace structures in the compatibility fixtures.
- Build a file-level dependency graph, preserving type and value dependencies and recording unresolved imports.
- Evaluate validated JSON policies for forbidden dependencies and dependency cycles.
- Report actionable source evidence with relative file paths and one-based positions. Produce deterministic results in versioned JSON.
- Provide a Node.js CLI with exit codes for completed analyses and failures. Follow the [MVP analysis contract](adr/0001-mvp-analysis-contract.md).
- Verify the behavior with automated tests and fixtures on Windows and Linux.

The MVP excludes an Angular frontend, a NestJS backend, databases, AI features, a GitHub integration, and external services. Angular is part of the target repository profile. GitHub Actions in this repository is development infrastructure.

## Product requirements

- Run the audit locally and keep source files on the machine performing the analysis.
- Evaluate the same inputs consistently under the same compiler, configuration, and filesystem semantics.
- Explain each finding with the rule and source location needed to investigate it.
- Return an explicit failure when incomplete analysis prevents a reliable verdict.

See the [architecture](ARCHITECTURE.md) for boundaries and the [roadmap](ROADMAP.md) for implementation gates.
