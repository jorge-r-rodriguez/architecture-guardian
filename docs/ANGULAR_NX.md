# Angular/Nx fixture

The fixture models a TypeScript-based Nx workspace with `storefront` and `backoffice` applications and four libraries for order domain, application logic, infrastructure and a shared UI. The applications use Angular standalone components. Each project owns a TypeScript config and Nx project metadata. The solution uses project references and public barrels. Nested project configs inherit aliases from the root, including mappings between applications and libraries and between libraries.

The fixture supplies small, synthetic type declarations for `@angular/core`, `@angular/platform-browser` and `rxjs`. Preparation copies them into the temporary workspace's physical `node_modules` to exercise normal TypeScript package resolution. It also materializes the `project.fixture.json` and `package.fixture.json` templates as `project.json` and `package.json` in the copy. The templates stay outside product project discovery and remain covered by formatting. Neither preparation nor scanning installs Angular, Nx or RxJS in the fixture. The analysis covers TypeScript dependency declarations. Angular build, template compilation and runtime behavior are outside this validation.

## Run the fixture

Build the Guardian projects first. The preparation script prints the path of a fresh temporary copy and leaves the versioned fixture untouched.

```sh
bun run nx run-many -t build
fixture=$(node fixtures/angular-nx-workspace/prepare.mjs)
node packages/cli/dist/bin.js scan --path "$fixture"
node packages/cli/dist/bin.js scan --path "$fixture" --tsconfig tsconfig.regressions.json --format json
node packages/cli/dist/bin.js scan --path "$fixture" --tsconfig tsconfig.incomplete.json --format json
```

In PowerShell, use `$fixture = node fixtures/angular-nx-workspace/prepare.mjs` to capture the path. The default `--tsconfig` is `tsconfig.json`. Both architectural rules are enabled by the [fixture policy](../fixtures/angular-nx-workspace/guardian.policy.json).

| Scan configuration          | Exit | Expected outcome                                                                                                                                                                                                                                                      |
| --------------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tsconfig.json`             | `0`  | Two apps and four libraries are scanned with zero findings and diagnostics. Imports from the three local external packages are classified as external.                                                                                                                |
| `tsconfig.regressions.json` | `1`  | Two `ARCH-001` findings identify a type and a value dependency from domain to infrastructure. Three `ARCH-002` findings cover a two-file cycle, a three-file cycle, and a type-only cycle crossing the domain and infrastructure library boundaries through a barrel. |
| `tsconfig.incomplete.json`  | `2`  | A missing project reference blocks a complete result. All five findings from the regression scan remain visible.                                                                                                                                                      |

The regression configuration selects extra sources outside the normal project includes. This keeps the valid project-reference structure intact while exercising invalid file-level dependencies, independently of whether those dependencies would also fail an Nx or TypeScript build.

## Compatibility limits

| Condition                     | Cause and impact                                                                                                                                                      | Practical option                                                                                                                     |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Missing external declarations | TypeScript resolution uses the target's local files. Missing packages produce `UNRESOLVED_IMPORT` and exit `2` when needed by the scan.                               | Analyze a prepared target with physical dependencies inside the authorized root.                                                     |
| Linked dependencies           | The guarded reader rejects symlinks and Windows junctions, including in-root links. Layouts that resolve through links can produce `RESOLUTION_BLOCKED` and exit `2`. | Use a snapshot with physical package files. Allowing in-root links would require a separately reviewed containment strategy.         |
| Overlapping source ownership  | The scanner cannot select which compiler options to use when a file belongs to multiple selected projects. It issues `AMBIGUOUS_PROJECT` and exits `2`.               | Scan a narrower project configuration or use disjoint TS project includes. An explicit ownership model would need a separate design. |
| Angular and Nx metadata       | Guardian resolves TypeScript imports. Nx tags, executors, Angular templates, and runtime loading are outside the static graph.                                        | Use Guardian's [path-based policies](POLICIES.md) alongside Angular and Nx checks for framework and workspace behavior.              |
