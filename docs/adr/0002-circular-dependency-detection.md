# ADR 0002 · Circular dependency detection

Status — Accepted and implemented in Stage 2.2.

## Decision

`ARCH-002` evaluates the existing file graph in the domain. The rule is opt-in. The [version 1 policy format](../POLICIES.md) accepts one optional entry, enabled by default when present, with `all`, `value`, and `type` selection. Existing policies without the entry continue to evaluate exactly their original rules.

Filter internal edges by kind before running iterative Tarjan. A strongly connected component (SCC) with more than one file is cyclic. A single-file component is cyclic if it has a self-edge. Emit one finding for each cyclic SCC. Tarjan identifies the components in one traversal using outgoing edges, which avoids building a transposed graph or enumerating all simple cycles. Explicit DFS frames and a separate stack for pending SCC members avoid recursion depth limits in the domain.

## Representative route

Sort the component's file paths using locale-independent string order and choose its first file as the anchor. Run an iterative depth-first search inside the component and take the first return to the anchor. Sort candidate edges by destination path, source position, kind and module specifier. For a multi-file SCC, skip an anchor self-edge as a witness so that the route crosses files. The route may cover a subset of the component. Each edge points to an originating source declaration. Parallel or duplicate edges do not create extra findings.

For `V` files and `E` dependency records, building the filtered adjacency and identifying SCCs takes `O(V + E)` time and space. Adjacency stores references to existing graph edges. Finding routes adds at most one traversal of the visited edges in cyclic SCCs and sorting for determinism. The extra sorting cost is `O(sum(s log s) + sum(d log d) + C log C)`, where `s` is each cyclic component's size, `d` is the number of internal candidate edges per file visited for its witness, and `C` is the number of cyclic SCCs. The cycle rule uses `O(V + E)` space including its output.

## Report compatibility

Report schema `1` stays in use. `ARCH-001` findings retain their exact shape. Opting in to `ARCH-002` adds a new finding variant distinguished by `ruleId`. It carries `severity: "blocking"`, sorted `files` for the whole SCC, and a `cycle` array. The array lists edges in route order, with `source` (file, line, column), `target`, `specifier`, and `kind` per edge. The common finding fields show the first edge so existing location-based sorting and navigation still apply. The last edge targets the first file again.

A mixed import or reexport contributes one edge of each kind. Both participate in `all`, and the selected kind participates in `type` or `value`. A value cycle suggests possible cyclic module initialization. The static graph does not establish a runtime failure.

The CLI reports findings even when a blocking diagnostic makes the analysis incomplete. Exit code `2` takes precedence in that case, as defined in [ADR 0001](0001-mvp-analysis-contract.md).
