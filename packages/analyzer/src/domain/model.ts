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

export type ForbiddenDependencyPolicy = Readonly<{
  id: 'ARCH-001';
  from: string;
  to: string;
}>;
export type CircularDependencyPolicy = Readonly<{
  id: 'ARCH-002';
  enabled: boolean;
  dependencyKind: 'all' | DependencyKind;
}>;
export type Policy = ForbiddenDependencyPolicy | CircularDependencyPolicy;

export type DependencyEvidence = Readonly<{
  source: Evidence;
  target: string;
  specifier: string;
  kind: DependencyKind;
}>;

export type ForbiddenDependencyViolation = DependencyEvidence &
  Readonly<{
    ruleId: 'ARCH-001';
    message: string;
  }>;
export type CircularDependencyViolation = DependencyEvidence &
  Readonly<{
    ruleId: 'ARCH-002';
    message: string;
    severity: 'blocking';
    files: readonly string[];
    cycle: readonly DependencyEvidence[];
  }>;
export type Violation =
  ForbiddenDependencyViolation | CircularDependencyViolation;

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
