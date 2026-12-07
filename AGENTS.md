<!-- nx configuration start-->
<!-- Leave the start & end comments to automatically receive updates. -->

# General Guidelines for working with Nx

- For navigating/exploring the workspace, invoke the `nx-workspace` skill first - it has patterns for querying projects, targets, and dependencies
- When running tasks (for example build, lint, test, e2e, etc.), always prefer running the task through `nx` (i.e. `nx run`, `nx run-many`, `nx affected`) instead of using the underlying tooling directly
- Run the workspace's Nx CLI with `bun run nx` to use the locally installed version.
- You have access to the Nx MCP server and its tools, use them to help the user
- For Nx plugin best practices, check `node_modules/@nx/<plugin>/PLUGIN.md`. Not all plugins have this file - proceed without it if unavailable.
- NEVER guess CLI flags - always check nx_docs or `--help` first when unsure

## Scaffolding & Generators

- For scaffolding tasks (creating apps, libs, project structure, setup), ALWAYS invoke the `nx-generate` skill FIRST before exploring or calling MCP tools

## When to use nx_docs

- USE for: advanced config options, unfamiliar flags, migration guides, plugin configuration, edge cases
- DON'T USE for: basic generator syntax (`nx g @nx/react:app`), standard commands, things you already know
- The `nx-generate` skill handles generator discovery internally - don't call nx_docs just to look up generator syntax

<!-- nx configuration end-->

## Architecture Guardian

- Keep Nx Minimal, Node.js 22, Bun, TypeScript Project References, and the `packages/*` workspace layout. Use the `@architecture-guardian` package scope.
- Follow the approved scope in [Product](docs/PRODUCT.md) and the delivery order in [Roadmap](docs/ROADMAP.md).
- Follow the dependency direction and composition root defined in [Architecture](docs/ARCHITECTURE.md).
- Treat target repositories as untrusted data and follow the [MVP analysis contract](docs/adr/0001-mvp-analysis-contract.md). Changes to observable analysis behavior should update the contract and its tests together.
- Write public product documentation in English and reports to the project owner in Spanish.
- Keep third-party licenses and notices with any reused material. See [Third-party notices](THIRD_PARTY_NOTICES).
