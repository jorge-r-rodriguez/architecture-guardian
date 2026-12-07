# Roadmap

The product foundation and first executable audit are implemented. The remaining milestones lead to 0.1.0.

| Milestone              | Depends on             | Completion criteria                                                                                                                                                            |
| ---------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Product foundation     | Workspace baseline     | Align the namespace and lockfile, document the MVP contract and planned architecture, and verify a frozen installation and Nx configuration.                                   |
| First executable audit | Product foundation     | Create the analyzer and CLI packages. Scan a local TypeScript fixture, report one forbidden dependency with source evidence, and test completed, blocked, and incomplete runs. |
| MVP coverage           | First executable audit | Detect cycles with per-edge evidence, define which edge kinds participate, and validate an Angular/Nx-style fixture with aliases and project references.                       |
| 0.1.0 readiness        | MVP coverage           | Run fixture and CLI tests on Windows and Linux. Verify deterministic reports, the versioned JSON and exit-code contract, and the target repository read boundary.              |

Keep acceptance checks tied to the [product scope](PRODUCT.md) and [analysis contract](adr/0001-mvp-analysis-contract.md). The initial architecture has two packages. Revisit additional packages when implementation exposes a concrete need.
