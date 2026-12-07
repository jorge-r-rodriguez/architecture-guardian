import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  analyzeRepository,
  createTypeScriptReader,
  parsePolicies,
  Repository,
} from '../dist/index.js';
import { evaluateForbiddenDependencies } from '../dist/domain/forbidden-dependencies.js';

const policies = [
  { id: 'ARCH-001', from: 'src/domain/**', to: 'src/*/storage.ts' },
];
const edge = (
  kind,
  target = { kind: 'internal', path: 'src/infrastructure/storage.ts' },
) => ({
  kind,
  target,
  specifier: '@infra/storage',
  source: { file: 'src/domain/model.ts', line: 2, column: 7 },
});
const graph = (...dependencies) => ({ files: [], dependencies });

test('ARCH-001 evaluates both edge kinds, matches path segments and ignores external edges', () => {
  const findings = evaluateForbiddenDependencies(
    graph(
      edge('type'),
      edge('value'),
      edge('value', { kind: 'external' }),
      edge('value', {
        kind: 'internal',
        path: 'src/elsewhere/nested/storage.ts',
      }),
    ),
    [...policies, ...policies],
  );
  assert.deepEqual(
    findings.map(({ kind }) => kind),
    ['type', 'value'],
  );
  assert.ok(
    findings.every(
      ({ ruleId, target }) =>
        ruleId === 'ARCH-001' && target === 'src/infrastructure/storage.ts',
    ),
  );
  assert.equal(
    evaluateForbiddenDependencies(graph(edge('value')), [
      { id: 'ARCH-001', from: '**/src/domain/**', to: '**/storage.ts' },
    ]).length,
    1,
  );
});

test('policy validation rejects missing, unknown or invalid fields', () => {
  const valid = { version: 1, rules: policies };
  assert.deepEqual(parsePolicies(JSON.stringify(valid)), policies);
  for (const invalid of [
    '{}',
    '{',
    '{"version":1,"rules":[]}',
    JSON.stringify({ ...valid, version: 2 }),
    JSON.stringify({ ...valid, extra: true }),
    ...['../domain/**', '/domain/**', 'C:/domain/**', 'src/dom*'].map((from) =>
      JSON.stringify({ ...valid, rules: [{ ...policies[0], from }] }),
    ),
  ]) {
    assert.throws(() => parsePolicies(invalid));
  }
});

test('application preserves findings, sorts by evidence, and marks blocking diagnostics incomplete', () => {
  const diagnostics = [
    { code: 'Z', message: 'last', blocking: true },
    { code: 'A', message: 'first', blocking: false },
  ];
  const result = analyzeRepository(
    () => ({ graph: graph(edge('value'), edge('type')), diagnostics }),
    'tsconfig.json',
    policies,
  );
  assert.equal(result.status, 'incomplete');
  assert.deepEqual(
    result.findings.map(({ kind }) => kind),
    ['type', 'value'],
  );
  assert.deepEqual(
    result.diagnostics.map(({ code }) => code),
    ['A', 'Z'],
  );
  assert.deepEqual(
    diagnostics.map(({ code }) => code),
    ['Z', 'A'],
  );
});

function scan(name) {
  const repository = new Repository(
    fileURLToPath(new URL(`../../../fixtures/${name}/`, import.meta.url)),
  );
  return analyzeRepository(
    createTypeScriptReader(repository),
    'tsconfig.json',
    parsePolicies(repository.readText('guardian.policy.json')),
  );
}

test('TypeScript reads project references and extends, resolves aliases and relative reexports', () => {
  const result = scan('non-compliant-project');
  assert.equal(result.status, 'complete', JSON.stringify(result.diagnostics));
  assert.deepEqual(
    result.graph.files.map(({ path }) => path),
    ['src/domain/consumer.ts', 'src/infrastructure/storage.ts'],
  );
  assert.deepEqual(
    result.graph.dependencies.map(({ kind, specifier }) => [kind, specifier]),
    [
      ['type', '@infra/storage.js'],
      ['value', '@infra/storage.js'],
      ['type', '../infrastructure/storage.js'],
    ],
  );
  assert.deepEqual(
    result.findings.map(({ source }) => [
      source.file,
      source.line,
      source.column,
    ]),
    [
      ['src/domain/consumer.ts', 1, 39],
      ['src/domain/consumer.ts', 1, 39],
      ['src/domain/consumer.ts', 2, 30],
    ],
  );
});

test('TypeScript reports unresolved imports and unsupported dynamic calls', () => {
  const result = scan('incomplete-project');
  assert.equal(result.status, 'incomplete');
  assert.deepEqual(
    result.diagnostics.map(({ code }) => code),
    ['UNRESOLVED_IMPORT', 'UNSUPPORTED_IMPORT'],
  );
  assert.deepEqual(result.graph.dependencies[0].target, { kind: 'unresolved' });
});
