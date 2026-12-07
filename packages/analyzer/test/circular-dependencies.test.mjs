import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePolicies } from '../dist/index.js';
import { evaluateCircularDependencies } from '../dist/domain/circular-dependencies.js';

function edge(from, to, kind = 'value', line = 1, specifier = to) {
  return {
    source: { file: from, line, column: 7 },
    target: { kind: 'internal', path: to },
    kind,
    specifier,
  };
}

function graph(paths, dependencies) {
  return { files: paths.map((path) => ({ path })), dependencies };
}

function route({ cycle }) {
  return [cycle[0].source.file, ...cycle.map(({ target }) => target)];
}

test('empty, isolated and acyclic graphs have no ARCH-002 findings', () => {
  for (const input of [
    graph([], []),
    graph(['a'], []),
    graph(['a', 'b', 'c'], [edge('a', 'b'), edge('b', 'c'), edge('a', 'c')]),
    graph(
      ['a'],
      [
        { ...edge('a', 'a'), target: { kind: 'external' } },
        { ...edge('a', 'a'), target: { kind: 'unresolved' } },
      ],
    ),
  ]) {
    assert.deepEqual(evaluateCircularDependencies(input, 'all'), []);
  }
});

test('one finding per independent SCC includes self, direct and indirect cycles', () => {
  const result = evaluateCircularDependencies(
    graph(
      ['a', 'b', 'c', 'd', 'e', 'f'],
      [
        edge('a', 'a', 'type'),
        edge('a', 'b'),
        edge('b', 'c'),
        edge('c', 'b'),
        edge('c', 'd'),
        edge('d', 'e'),
        edge('e', 'f'),
        edge('f', 'd'),
      ],
    ),
    'all',
  );
  assert.deepEqual(
    result.map(({ files }) => files),
    [['a'], ['b', 'c'], ['d', 'e', 'f']],
  );
  assert.deepEqual(result.map(route), [
    ['a', 'a'],
    ['b', 'c', 'b'],
    ['d', 'e', 'f', 'd'],
  ]);
  assert.ok(
    result.every(
      ({ severity, ruleId }) =>
        severity === 'blocking' && ruleId === 'ARCH-002',
    ),
  );
});

test('overlapping cycles and parallel edges yield one canonical finding with original evidence', () => {
  const paths = ['a', 'b', 'c'];
  const duplicate = edge('a', 'b', 'value', 2, '@alias/b');
  const dependencies = [
    edge('a', 'a'),
    edge('a', 'c'),
    edge('c', 'a'),
    edge('b', 'a', 'type', 4),
    edge('a', 'b', 'value', 9),
    duplicate,
    duplicate,
    edge('a', 'b', 'type', 2, '@alias/b'),
  ];
  const result = evaluateCircularDependencies(
    graph(paths, dependencies),
    'all',
  );
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].files, ['a', 'b', 'c']);
  assert.deepEqual(route(result[0]), ['a', 'b', 'a']);
  assert.deepEqual(result[0].cycle, [
    {
      source: { file: 'a', line: 2, column: 7 },
      target: 'b',
      kind: 'type',
      specifier: '@alias/b',
    },
    {
      source: { file: 'b', line: 4, column: 7 },
      target: 'a',
      kind: 'type',
      specifier: 'a',
    },
  ]);
  assert.deepEqual(
    evaluateCircularDependencies(
      graph([...paths].reverse(), [...dependencies].reverse()),
      'all',
    ),
    result,
  );
  assert.deepEqual(
    evaluateCircularDependencies(
      graph(
        ['b', 'c', 'a'],
        [...dependencies.slice(4), ...dependencies.slice(0, 4)],
      ),
      'all',
    ),
    result,
  );
});

test('kind selection distinguishes type-only, value-only and mixed components', () => {
  const input = graph(
    ['a', 'b', 'c', 'd', 'e', 'f'],
    [
      edge('a', 'b', 'type'),
      edge('b', 'a', 'type'),
      edge('c', 'd'),
      edge('d', 'c'),
      edge('e', 'f', 'type'),
      edge('f', 'e'),
    ],
  );
  assert.deepEqual(
    evaluateCircularDependencies(input, 'all').map(({ files }) => files),
    [
      ['a', 'b'],
      ['c', 'd'],
      ['e', 'f'],
    ],
  );
  assert.deepEqual(
    evaluateCircularDependencies(input, 'type').map(({ files }) => files),
    [['a', 'b']],
  );
  assert.deepEqual(
    evaluateCircularDependencies(input, 'value').map(({ files }) => files),
    [['c', 'd']],
  );
});

test('deep chains and large rings do not use the call stack', () => {
  const size = 20_000;
  const paths = Array.from({ length: size }, (_, index) =>
    String(index).padStart(5, '0'),
  );
  const chain = paths.slice(1).map((next, index) => edge(paths[index], next));
  assert.deepEqual(
    evaluateCircularDependencies(graph(paths, chain), 'all'),
    [],
  );
  const ring = evaluateCircularDependencies(
    graph(paths, [...chain, edge(paths.at(-1), paths[0])]),
    'all',
  );
  assert.equal(ring.length, 1);
  assert.equal(ring[0].files.length, size);
  assert.equal(ring[0].cycle.length, size);
  assert.equal(ring[0].cycle.at(-1).target, paths[0]);
});

test('version 1 validates opt-in, defaults, disabled state and strict selectors', () => {
  const parse = (...rules) =>
    parsePolicies(JSON.stringify({ version: 1, rules }));
  assert.deepEqual(parse({ id: 'ARCH-002' }), [
    { id: 'ARCH-002', enabled: true, dependencyKind: 'all' },
  ]);
  assert.deepEqual(
    parse({ id: 'ARCH-002', enabled: false, dependencyKind: 'type' }),
    [{ id: 'ARCH-002', enabled: false, dependencyKind: 'type' }],
  );
  for (const bad of [
    { enabled: 'false' },
    { enabled: null },
    { dependencyKind: 'both' },
    { dependencyKind: null },
    { from: '**' },
    { severities: [] },
  ]) {
    assert.throws(() => parse({ id: 'ARCH-002', ...bad }));
  }
  assert.throws(
    () => parse({ id: 'ARCH-002' }, { id: 'ARCH-002', enabled: false }),
    /only once/u,
  );
});
