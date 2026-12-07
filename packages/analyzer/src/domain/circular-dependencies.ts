import type {
  CircularDependencyPolicy,
  CircularDependencyViolation,
  Dependency,
  DependencyEvidence,
  DependencyGraph,
} from './model.js';
import { compareEvidence, compareText } from './ordering.js';

type InternalEdge = Dependency &
  Readonly<{
    target: Extract<Dependency['target'], { kind: 'internal' }>;
  }>;
type Adjacency = ReadonlyMap<string, readonly InternalEdge[]>;
type Visit = { index: number; lowLink: number; onStack: boolean };
type Frame = { file: string; nextEdge: number };

function isInternal(edge: Dependency): edge is InternalEdge {
  return edge.target.kind === 'internal';
}

function* stronglyConnected(adjacency: Adjacency): Generator<string[]> {
  const visits = new Map<string, Visit>();
  const pending: string[] = [];
  const frames: Frame[] = [];

  function enter(file: string) {
    const index = visits.size;
    visits.set(file, { index, lowLink: index, onStack: true });
    pending.push(file);
    frames.push({ file, nextEdge: 0 });
  }

  for (const root of adjacency.keys()) {
    if (visits.has(root)) continue;
    enter(root);
    while (frames.length) {
      const frame = frames.at(-1)!;
      const visit = visits.get(frame.file)!;
      const edge = adjacency.get(frame.file)![frame.nextEdge];

      if (edge) {
        frame.nextEdge++;
        const next = visits.get(edge.target.path);
        if (!next) enter(edge.target.path);
        else if (next.onStack)
          visit.lowLink = Math.min(visit.lowLink, next.index);
        continue;
      }

      frames.pop();
      const parent = frames.at(-1);
      if (parent) {
        const parentVisit = visits.get(parent.file)!;
        parentVisit.lowLink = Math.min(parentVisit.lowLink, visit.lowLink);
      }
      if (visit.lowLink === visit.index) {
        const component: string[] = [];
        let file: string;
        do {
          file = pending.pop()!;
          visits.get(file)!.onStack = false;
          component.push(file);
        } while (file !== frame.file);
        yield component;
      }
    }
  }
}

function compareEdges(a: InternalEdge, b: InternalEdge): number {
  return (
    compareText(a.target.path, b.target.path) ||
    compareEvidence(a.source, b.source) ||
    compareText(a.kind, b.kind) ||
    compareText(a.specifier, b.specifier)
  );
}

function representativeRoute(
  files: readonly string[],
  adjacency: Adjacency,
): DependencyEvidence[] {
  const first = files[0];
  const members = new Set(files);
  const visited = new Set([first]);
  const path: InternalEdge[] = [];
  const neighbors = (file: string) =>
    adjacency
      .get(file)!
      .filter(({ target }) => members.has(target.path))
      .sort(compareEdges)
      .values();
  const frames = [neighbors(first)];

  // Find the first return to the anchor in canonical traversal order.
  // For a multi-file SCC, skip an anchor self-loop so the witness crosses files.
  while (frames.length) {
    const next = frames.at(-1)!.next();
    if (next.done) {
      frames.pop();
      path.pop();
      continue;
    }
    const edge = next.value;
    const target = edge.target.path;
    if (target === first && (files.length === 1 || path.length > 0)) {
      return [...path, edge].map(({ source, target, specifier, kind }) => ({
        source,
        target: target.path,
        specifier,
        kind,
      }));
    }
    if (visited.has(target)) continue;
    visited.add(target);
    path.push(edge);
    frames.push(neighbors(target));
  }
  throw new Error('A cyclic component must have a route back to its anchor.');
}

export function evaluateCircularDependencies(
  graph: DependencyGraph,
  dependencyKind: CircularDependencyPolicy['dependencyKind'],
): CircularDependencyViolation[] {
  const adjacency = new Map<string, InternalEdge[]>();
  for (const { path } of graph.files) adjacency.set(path, []);
  for (const edge of graph.dependencies) {
    if (
      !isInternal(edge) ||
      (dependencyKind !== 'all' && edge.kind !== dependencyKind)
    )
      continue;
    const { source, target } = edge;
    let outgoing = adjacency.get(source.file);
    if (!outgoing) {
      outgoing = [];
      adjacency.set(source.file, outgoing);
    }
    if (!adjacency.has(target.path)) adjacency.set(target.path, []);
    outgoing.push(edge);
  }

  const findings: CircularDependencyViolation[] = [];
  for (const files of stronglyConnected(adjacency)) {
    if (
      files.length === 1 &&
      !adjacency.get(files[0])!.some(({ target }) => target.path === files[0])
    )
      continue;
    files.sort(compareText);
    const cycle = representativeRoute(files, adjacency);
    findings.push({
      ruleId: 'ARCH-002',
      severity: 'blocking',
      message: `Circular dependency among ${files.length} file(s).`,
      ...cycle[0],
      files,
      cycle,
    });
  }
  return findings.sort((a, b) => compareText(a.files[0], b.files[0]));
}
