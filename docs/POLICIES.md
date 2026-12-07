# Policy configuration

The CLI reads `guardian.policy.json` from the analyzed root by default. Use `--policy` to select another JSON file inside that root. The document requires `version: 1` and a non-empty `rules` array.

```json
{
  "version": 1,
  "rules": [
    {
      "id": "ARCH-001",
      "from": "src/domain/**",
      "to": "src/infrastructure/**"
    },
    { "id": "ARCH-002", "dependencyKind": "all" }
  ]
}
```

## ARCH-001 · Forbidden dependency

Each entry requires `from` and `to` and evaluates both type and value dependencies between internal files. Patterns match the full repository-relative path, use forward slashes and are case-sensitive. A literal segment matches itself, `*` matches one segment, and `**` matches zero or more. Absolute paths, dot and parent segments, and partial-segment wildcards are invalid. Multiple restrictions are allowed. A single edge of a given kind produces one finding even if multiple restrictions match it.

## ARCH-002 · Circular dependency

Add one `ARCH-002` entry to enable cycle detection. `enabled` is optional and defaults to `true`. Set it to `false` to disable the check. Policies without an `ARCH-002` entry retain their existing behavior. Duplicate entries, unknown fields and invalid selectors are policy errors and produce exit code `2`.

| `dependencyKind` | Internal edges considered |
| ---------------- | ------------------------- |
| `all` (default)  | Type and value            |
| `value`          | Value only                |
| `type`           | Type only                 |

A mixed declaration contributes an edge of each kind. Filtering happens before identifying strongly connected components, so a change of mode can split a component or remove a cycle. Type-only cycles are architectural coupling. Value cycles indicate possible runtime dependency cycles. Runtime effects depend on module initialization and usage.

Each cyclic component yields one blocking finding. The report lists all members and shows a representative closed route with evidence for each edge. See [ADR 0002](adr/0002-circular-dependency-detection.md) for ordering and report fields, and the [analysis contract](adr/0001-mvp-analysis-contract.md) for exit codes and analysis completeness.
