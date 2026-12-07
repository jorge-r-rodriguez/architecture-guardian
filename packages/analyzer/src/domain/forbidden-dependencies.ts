import type {
  DependencyGraph,
  ForbiddenDependencyPolicy,
  ForbiddenDependencyViolation,
} from './model.js';

// Each glob segment consumes exactly one path segment, except ** which can
// consume zero or more. Keep only the reachable positions after each step.
function matches(pattern: string, file: string): boolean {
  const parts = file.split('/');
  let positions = new Set([0]);
  for (const segment of pattern.split('/')) {
    if (positions.size === 0) return false;
    if (segment === '**') {
      const start = Math.min(...positions);
      positions = new Set(
        Array.from(
          { length: parts.length - start + 1 },
          (_, index) => start + index,
        ),
      );
      continue;
    }
    positions = new Set(
      [...positions]
        .filter(
          (index) =>
            index < parts.length &&
            (segment === '*' || segment === parts[index]),
        )
        .map((index) => index + 1),
    );
  }
  return positions.has(parts.length);
}

export function evaluateForbiddenDependencies(
  graph: DependencyGraph,
  policies: readonly ForbiddenDependencyPolicy[],
): ForbiddenDependencyViolation[] {
  const findings: ForbiddenDependencyViolation[] = [];
  for (const { source, target, kind, specifier } of graph.dependencies) {
    if (target.kind !== 'internal') continue;
    if (
      !policies.some(
        ({ from, to }) =>
          matches(from, source.file) && matches(to, target.path),
      )
    ) {
      continue;
    }
    findings.push({
      ruleId: 'ARCH-001',
      message: 'A policy forbids this dependency.',
      source,
      target: target.path,
      specifier,
      kind,
    });
  }
  return findings;
}
