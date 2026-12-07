# Architecture Guardian

Architecture Guardian is an open-source project for checking whether TypeScript repositories follow a team's architecture rules. The planned 0.1.0 release will analyze repositories locally, starting with Angular and Nx workspace conventions. It will report forbidden dependencies and cycles with source locations that reviewers can inspect.

The repository currently contains the workspace and product foundation. The analyzer and CLI are planned.

## Verify the workspace

Use Node.js 22.22.3 and Bun 1.4.2, as specified by `.node-version` and `package.json`.

```sh
bun install --frozen-lockfile
bun run nx show projects --json
bun run nx sync:check
```

Project discovery currently returns `[]`. The workspace uses Nx Minimal, TypeScript Project References, and the `packages/*` layout. Workspace packages use the `@architecture-guardian` scope.

## Documentation

- [Product scope](docs/PRODUCT.md)
- [Architecture and repository safety](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Related tools](docs/COMPETITORS.md)
- [MVP analysis contract](docs/adr/0001-mvp-analysis-contract.md)
- [Contributor and agent instructions](AGENTS.md)

## License

Original project material is licensed under [Apache License 2.0](LICENSE). See [Third-party notices](THIRD_PARTY_NOTICES) for the licenses that apply to reused material.
