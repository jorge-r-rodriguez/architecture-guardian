export { analyzeRepository } from './application/analyze.js';
export type { AnalysisResult, Diagnostic, Violation } from './domain/model.js';
export { parsePolicies } from './infrastructure/policies.js';
export { Repository } from './infrastructure/repository.js';
export { createTypeScriptReader } from './infrastructure/typescript-reader.js';
