import { evaluateForbiddenDependencies } from '../domain/forbidden-dependencies.js';
import type {
  AnalysisResult,
  DependencyGraph,
  Diagnostic,
  Evidence,
  Policy,
} from '../domain/model.js';

export type ReadDependencies = (configPath: string) => Readonly<{
  graph: DependencyGraph;
  diagnostics: readonly Diagnostic[];
}>;

export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareEvidence(a?: Evidence, b?: Evidence): number {
  return (
    compareText(a?.file ?? '', b?.file ?? '') ||
    (a?.line ?? 0) - (b?.line ?? 0) ||
    (a?.column ?? 0) - (b?.column ?? 0)
  );
}

export function analyzeRepository(
  readDependencies: ReadDependencies,
  configPath: string,
  policies: readonly Policy[],
): AnalysisResult {
  const { graph, diagnostics } = readDependencies(configPath);
  const findings = evaluateForbiddenDependencies(graph, policies);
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
