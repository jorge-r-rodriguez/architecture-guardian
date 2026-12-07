export type SourceFile = Readonly<{ path: string }>;
export type DependencyKind = 'type' | 'value';
export type Evidence = Readonly<{ file: string; line: number; column: number }>;

export type DependencyTarget =
  | Readonly<{ kind: 'internal'; path: string }>
  | Readonly<{ kind: 'external' | 'unresolved' }>;

export type Dependency = Readonly<{
  kind: DependencyKind;
  specifier: string;
  source: Evidence;
  target: DependencyTarget;
}>;

export type DependencyGraph = Readonly<{
  files: readonly SourceFile[];
  dependencies: readonly Dependency[];
}>;

export type Policy = Readonly<{ id: 'ARCH-001'; from: string; to: string }>;

export type Violation = Readonly<{
  ruleId: Policy['id'];
  message: string;
  source: Evidence;
  target: string;
  specifier: string;
  kind: DependencyKind;
}>;

export type Diagnostic = Readonly<{
  code: string;
  message: string;
  source?: Evidence;
  specifier?: string;
  blocking: boolean;
}>;

export type AnalysisResult = Readonly<{
  status: 'complete' | 'incomplete';
  graph: DependencyGraph;
  findings: readonly Violation[];
  diagnostics: readonly Diagnostic[];
}>;
