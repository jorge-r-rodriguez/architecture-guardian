# Architecture Guardian

Architecture Guardian checks whether local TypeScript repositories follow a team's architecture rules. The first implementation reports forbidden file dependencies with their source locations. Cycle detection and representative Angular/Nx compatibility fixtures are planned for 0.1.0.

## Build and run the CLI

Use Node.js 22.22.3 and Bun 1.4.2, as specified by `.node-version` and `package.json`.

```sh
bun install --frozen-lockfile
bun run nx sync:check
bun run nx run-many -t typecheck build test boundaries
```

Run the compiled CLI with Node.js. The first command reports three blocking findings and exits with code `1`. The second prints a complete JSON report with no findings and exits with code `0`.

```sh
node packages/cli/dist/bin.js scan --path fixtures/non-compliant-project
node packages/cli/dist/bin.js scan --path fixtures/compliant-project --format json
```

`--path` sets the authorized root. `--tsconfig` defaults to `tsconfig.json` and `--policy` defaults to `guardian.policy.json`. These paths are relative to the root or absolute paths inside it. Use `--format text` for text or `--format json` for schema version 1. Exit code `2` signals an error or an incomplete audit.

The policy file uses JSON version 1. `ARCH-001` checks both type and value dependencies between internal files.

```json
{
  "version": 1,
  "rules": [
    { "id": "ARCH-001", "from": "src/domain/**", "to": "src/infrastructure/**" }
  ]
}
```

See the [analysis contract](docs/adr/0001-mvp-analysis-contract.md) for path pattern semantics, supported import forms, and incomplete scans.

## Documentation

- [Product scope](docs/PRODUCT.md)
- [Architecture and repository safety](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Related tools](docs/COMPETITORS.md)
- [MVP analysis contract](docs/adr/0001-mvp-analysis-contract.md)
- [Contributor and agent instructions](AGENTS.md)

## License

Original project material is licensed under [Apache License 2.0](LICENSE). See [Third-party notices](THIRD_PARTY_NOTICES) for the licenses that apply to reused material.
