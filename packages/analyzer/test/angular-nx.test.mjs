import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { test } from 'node:test';
import { prepareAngularNxFixture } from '../../../fixtures/angular-nx-workspace/prepare.mjs';
import {
  analyzeRepository,
  createTypeScriptReader,
  parsePolicies,
  Repository,
} from '../dist/index.js';

function openFixture(t, options) {
  const root = prepareAngularNxFixture(options);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repository = new Repository(root);
  const reader = createTypeScriptReader(repository);
  const policies = parsePolicies(repository.readText('guardian.policy.json'));
  return (config = 'tsconfig.json') =>
    analyzeRepository(reader, config, policies);
}

test('Angular/Nx project references resolve inherited aliases and preserve type/value edges', (t) => {
  const result = openFixture(t)();
  assert.equal(result.status, 'complete', JSON.stringify(result.diagnostics));
  assert.deepEqual(result.findings, []);
  const { files, dependencies } = result.graph;
  assert.equal(files.length, 12);
  assert.ok(files.every(({ path }) => /^(?:apps|libs)\//u.test(path)));
  assert.ok(files.some(({ path }) => path === 'apps/storefront/src/main.ts'));
  assert.ok(files.some(({ path }) => path === 'apps/backoffice/src/main.ts'));
  const aliases = [
    [
      'apps/storefront/src/storefront.component.ts',
      '@fixture/orders-application',
      'libs/orders/application/src/index.ts',
      ['value'],
    ],
    [
      'apps/backoffice/src/backoffice.component.ts',
      '@fixture/orders-infrastructure',
      'libs/orders/infrastructure/src/index.ts',
      ['value'],
    ],
    [
      'apps/storefront/src/storefront.component.ts',
      '@fixture/shared-ui',
      'libs/shared/ui/src/index.ts',
      ['value'],
    ],
    [
      'apps/backoffice/src/backoffice.component.ts',
      '@fixture/shared-ui',
      'libs/shared/ui/src/index.ts',
      ['value'],
    ],
    [
      'libs/orders/application/src/place-order.ts',
      '@fixture/orders-domain',
      'libs/orders/domain/src/index.ts',
      ['type', 'value'],
    ],
    [
      'libs/orders/infrastructure/src/memory-order.store.ts',
      '@fixture/orders-domain',
      'libs/orders/domain/src/index.ts',
      ['type'],
    ],
    [
      'libs/orders/domain/src/index.ts',
      './order.js',
      'libs/orders/domain/src/order.ts',
      ['type', 'value'],
    ],
  ];
  for (const [file, specifier, path, kinds] of aliases) {
    const edges = dependencies.filter(
      (edge) => edge.source.file === file && edge.specifier === specifier,
    );
    assert.deepEqual(
      edges.map(({ kind, target }) => [kind, target]),
      kinds.map((kind) => [kind, { kind: 'internal', path }]),
    );
  }
});

test('Angular and RxJS package declarations resolve as external edges without findings', (t) => {
  const result = openFixture(t)();
  const externals = result.graph.dependencies.filter(
    ({ target }) => target.kind === 'external',
  );
  assert.deepEqual(externals.map(({ specifier }) => specifier).sort(), [
    '@angular/core',
    '@angular/core',
    '@angular/core',
    '@angular/platform-browser',
    '@angular/platform-browser',
    'rxjs',
    'rxjs',
  ]);
  assert.deepEqual(
    externals
      .filter(({ specifier }) => specifier === 'rxjs')
      .map(({ kind }) => kind),
    ['type', 'value'],
  );
  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(result.findings, []);
});
