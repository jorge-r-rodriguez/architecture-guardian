import { evaluateCircularDependencies } from '../domain/circular-dependencies.js';
import { evaluateForbiddenDependencies } from '../domain/forbidden-dependencies.js';
import type {
  AnalysisResult,
  DependencyGraph,
  Diagnostic,
  Policy,
  Violation,
} from '../domain/model.js';
import { compareEvidence, compareText } from '../domain/ordering.js';

export type ReadDependencies = (configPath: string) => Readonly<{
  graph: DependencyGraph;
  diagnostics: readonly Diagnostic[];
}>;

export function analyzeRepository(
  readDependencies: ReadDependencies,
  configPath: string,
  policies: readonly Policy[],
): AnalysisResult {
  const { graph, diagnostics } = readDependencies(configPath);
  const forbidden = policies.filter((policy) => policy.id === 'ARCH-001');
  const circular = policies.find((policy) => policy.id === 'ARCH-002');
  const findings: Violation[] = forbidden.length
    ? evaluateForbiddenDependencies(graph, forbidden)
    : [];
  if (circular?.enabled) {
    for (const finding of evaluateCircularDependencies(
      graph,
      circular.dependencyKind,
    )) {
      findings.push(finding);
    }
  }
  return {
    status: diagnostics.some(({ blocking }) => blocking)
      ? 'incomplete'
      : 'complete',
    graph,
    findings: findings.sort(
      (a, b) =>
        compareEvidence(a.source, b.source) ||
        compareText(a.ruleId, b.ruleId) ||
        compareText(a.target, b.target) ||
        compareText(a.specifier, b.specifier) ||
        compareText(a.kind, b.kind),
    ),
    diagnostics: [...diagnostics].sort(
      (a, b) =>
        compareEvidence(a.source, b.source) ||
        compareText(a.code, b.code) ||
        compareText(a.specifier ?? '', b.specifier ?? '') ||
        compareText(a.message, b.message) ||
        Number(a.blocking) - Number(b.blocking),
    ),
  };
}
