# Roadmap

The product foundation, first executable audit and circular dependency rule are implemented. The [Angular/Nx fixture](ANGULAR_NX.md) now validates the representative workspace layout and documents the compatibility limits for 0.1.0.

| Milestone              | Depends on             | Completion criteria                                                                                                                                                            |
| ---------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Product foundation     | Workspace baseline     | Align the namespace and lockfile, document the MVP contract and planned architecture, and verify a frozen installation and Nx configuration.                                   |
| First executable audit | Product foundation     | Create the analyzer and CLI packages. Scan a local TypeScript fixture, report one forbidden dependency with source evidence, and test completed, blocked, and incomplete runs. |
| Circular dependencies  | First executable audit | Report one finding per cyclic component, with per-edge evidence and a selectable edge kind.                                                                                    |
| MVP compatibility      | Circular dependencies  | Validate an Angular/Nx-style fixture with aliases and project references.                                                                                                      |
| 0.1.0 readiness        | MVP compatibility      | Run fixture and CLI tests on Windows and Linux. Verify deterministic reports, the versioned JSON and exit-code contract, and the target repository read boundary.              |

Keep acceptance checks tied to the [product scope](PRODUCT.md) and [analysis contract](adr/0001-mvp-analysis-contract.md). The initial architecture has two packages. Revisit additional packages when implementation exposes a concrete need.
