import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { prepareAngularNxFixture } from '../../../fixtures/angular-nx-workspace/prepare.mjs';

const bin = fileURLToPath(new URL('../dist/bin.js', import.meta.url));
const fixture = (name) =>
  fileURLToPath(new URL(`../../../fixtures/${name}/`, import.meta.url));

function cli(path, ...args) {
  const env = { ...process.env };
  delete env.FORCE_COLOR;
  const result = spawnSync(
    process.execPath,
    [bin, 'scan', '--path', path, ...args],
    { encoding: 'utf8', env },
  );
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return result;
}

function json(path, ...args) {
  const result = cli(path, '--format=json', ...args);
  assert.equal(result.stderr, '');
  return { ...result, report: JSON.parse(result.stdout) };
}

function copyFixture(t, name) {
  const temp = mkdtempSync(join(tmpdir(), 'guardian fixture '));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const project = join(temp, 'target repository');
  cpSync(fixture(name), project, { recursive: true });
  return { temp, project };
}

function snapshot(root) {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .map((entry) => {
      const path = join(entry.parentPath, entry.name);
      return [
        relative(root, path),
        entry.isFile() ? readFileSync(path).toString('base64') : '<directory>',
      ];
    })
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

test('CLI reports pass, violations, and incomplete scans with distinct exit codes', () => {
  const clean = json(fixture('compliant-project'));
  assert.equal(clean.status, 0);
  assert.deepEqual(clean.report, {
    schemaVersion: 1,
    status: 'complete',
    findings: [],
    diagnostics: [],
  });
  const violation = json(fixture('non-compliant-project'));
  assert.equal(violation.status, 1);
  assert.equal(violation.report.status, 'complete');
  assert.equal(violation.report.findings.length, 3);
  assert.deepEqual(violation.report.findings[0].source, {
    file: 'src/domain/consumer.ts',
    line: 1,
    column: 39,
  });
  assert.equal(
    violation.report.findings[0].target,
    'src/infrastructure/storage.ts',
  );
  const incomplete = json(fixture('incomplete-project'));
  assert.equal(incomplete.status, 2);
  assert.equal(incomplete.report.status, 'incomplete');
  assert.equal(incomplete.report.diagnostics[0].code, 'UNRESOLVED_IMPORT');
});

test('CLI validates arguments and policies, and keeps text diagnostics on stderr', () => {
  const badPolicy = json(
    fixture('compliant-project'),
    '--policy',
    'invalid.policy.json',
  );
  assert.equal(badPolicy.status, 2);
  assert.equal(badPolicy.report.diagnostics[0].code, 'INVALID_POLICY');
  const badOption = json(fixture('compliant-project'), '--unknown');
  assert.equal(badOption.status, 2);
  assert.equal(badOption.report.diagnostics[0].code, 'INVALID_ARGUMENTS');
  const incomplete = cli(fixture('incomplete-project'));
  assert.equal(incomplete.status, 2);
  assert.match(incomplete.stdout, /Analysis incomplete/u);
  assert.match(
    incomplete.stderr,
    /src\/domain\/missing.ts:1:\d+ UNRESOLVED_IMPORT/u,
  );
});

test('CLI is deterministic across paths with spaces and LF/CRLF and leaves target files intact', (t) => {
  const { project } = copyFixture(t, 'non-compliant-project');
  const source = join(project, 'src', 'domain', 'consumer.ts');
  const original = readFileSync(source, 'utf8').replace(/\r\n/gu, '\n');
  writeFileSync(source, original.replace(/\n/gu, '\r\n'));
  const before = snapshot(project);
  const first = json(project);
  assert.equal(first.status, 1);
  assert.equal(first.stdout, json(project).stdout);
  assert.deepEqual(snapshot(project), before);
  writeFileSync(source, original);
  assert.equal(first.stdout, json(project).stdout);
});

test('CLI blocks outside policy paths, tsconfig extends, module paths, and junctions', (t) => {
  const { project, temp } = copyFixture(t, 'compliant-project');
  const outside = join(temp, 'outside');
  mkdirSync(outside);
  writeFileSync(
    join(outside, 'tsconfig.json'),
    '{"compilerOptions":{"module":"NodeNext"}}',
  );
  writeFileSync(
    join(outside, 'hidden.ts'),
    'export const secret = "OUTSIDE_SENTINEL";',
  );
  writeFileSync(
    join(outside, 'policy.json'),
    readFileSync(join(project, 'guardian.policy.json')),
  );

  for (const path of ['../outside/policy.json', join(outside, 'policy.json')]) {
    const policy = json(project, '--policy', path);
    assert.equal(policy.status, 2);
    assert.equal(policy.report.diagnostics[0].code, 'POLICY_BLOCKED');
  }
  writeFileSync(
    join(project, 'blocked.json'),
    '{"extends":"../outside/tsconfig.json","include":["src/**/*.ts"]}',
  );
  assert.equal(json(project, '--tsconfig', 'blocked.json').status, 2);
  assert.equal(
    json(project, '--tsconfig', join(outside, 'tsconfig.json')).status,
    2,
  );
  writeFileSync(
    join(project, 'blocked.json'),
    '{"include":["src/**/*.ts","../outside/**/*.ts"]}',
  );
  const outsideInclude = json(project, '--tsconfig', 'blocked.json');
  assert.equal(outsideInclude.status, 2);
  assert.ok(
    outsideInclude.report.diagnostics.some(
      ({ code }) => code === 'DISCOVERY_BLOCKED',
    ),
  );

  const source = join(project, 'src', 'domain', 'model.ts');
  writeFileSync(source, "export { secret } from '../../../outside/hidden.js';");
  assert.equal(json(project).status, 2);

  symlinkSync(
    outside,
    join(project, 'shortcut'),
    process.platform === 'win32' ? 'junction' : 'dir',
  );
  writeFileSync(
    join(project, 'blocked.json'),
    '{"extends":"./shortcut/tsconfig.json","include":["src/**/*.ts"]}',
  );
  assert.equal(json(project, '--tsconfig', 'blocked.json').status, 2);
  writeFileSync(source, "export { secret } from '../../shortcut/hidden.js';");
  const linked = json(project);
  assert.equal(linked.status, 2);
  assert.ok(
    linked.report.diagnostics.some(({ code }) => code === 'RESOLUTION_BLOCKED'),
  );
  assert.doesNotMatch(linked.stdout, /OUTSIDE_SENTINEL/u);
});

test('CLI preserves findings on partial scans and never executes target source or JS config', (t) => {
  const { project } = copyFixture(t, 'non-compliant-project');
  const source = join(project, 'src', 'domain', 'consumer.ts');
  const marker = join(project, 'executed.txt');
  writeFileSync(
    source,
    readFileSync(source, 'utf8') +
      `\nimport { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(marker)}, 'executed');\nrequire('missing');\n`,
  );
  writeFileSync(
    join(project, 'config.js'),
    `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'executed');`,
  );
  const before = snapshot(project);
  const result = json(project);
  assert.equal(result.status, 2);
  assert.equal(result.report.findings.length, 3);
  assert.ok(
    result.report.diagnostics.some(({ code }) => code === 'UNSUPPORTED_IMPORT'),
  );
  assert.equal(json(project, '--tsconfig', 'config.js').status, 2);
  assert.deepEqual(snapshot(project), before);
});

test('CLI follows supported type queries and resolves case according to the filesystem', (t) => {
  const { project } = copyFixture(t, 'non-compliant-project');
  const source = join(project, 'src', 'domain', 'consumer.ts');
  const name = process.platform === 'win32' ? 'STORAGE' : 'storage';
  writeFileSync(
    source,
    `export type Dependency = import('../infrastructure/${name}.js').Storage;\n`,
  );
  const result = json(project);
  assert.equal(result.status, 1, result.stdout);
  assert.equal(result.report.findings.length, 1);
  assert.equal(result.report.findings[0].kind, 'type');
  assert.equal(
    result.report.findings[0].target,
    'src/infrastructure/storage.ts',
  );
});

test('CLI reports closed routes from aliases and reexports with blocking evidence', () => {
  const project = fixture('circular-project');
  const before = snapshot(project);
  const result = json(project);
  assert.equal(result.status, 1);
  assert.equal(result.report.schemaVersion, 1);
  assert.equal(result.report.status, 'complete');
  const [mixed, self] = result.report.findings;
  assert.equal(result.report.findings.length, 2);
  assert.equal(mixed.ruleId, 'ARCH-002');
  assert.equal(mixed.severity, 'blocking');
  assert.deepEqual(mixed.files, [
    'src/alpha.ts',
    'src/beta.ts',
    'src/gamma.ts',
  ]);
  assert.deepEqual(
    mixed.cycle.map(({ source, target, kind, specifier }) => [
      source.file,
      source.line,
      source.column,
      target,
      kind,
      specifier,
    ]),
    [
      ['src/alpha.ts', 1, 33, 'src/beta.ts', 'type', '@fixture/beta.js'],
      ['src/beta.ts', 1, 31, 'src/gamma.ts', 'value', './gamma.js'],
      ['src/gamma.ts', 1, 28, 'src/alpha.ts', 'type', './alpha.js'],
    ],
  );
  assert.deepEqual(self.files, ['src/self.ts']);
  assert.equal(self.cycle[0].target, 'src/self.ts');
  assert.equal(json(project).stdout, result.stdout);
  const text = cli(project);
  assert.equal(text.status, 1);
  assert.match(
    text.stdout,
    /ARCH-002 \[blocking\] Circular dependency among 3 file\(s\)/u,
  );
  assert.match(
    text.stdout,
    /src\/beta\.ts:1:31 value dependency -> src\/gamma\.ts/u,
  );
  assert.deepEqual(snapshot(project), before);
});

test('CLI supports opt-in, disabled and filtered cycle checks alongside legacy ARCH-001', (t) => {
  const { project } = copyFixture(t, 'circular-project');
  const policyPath = join(project, 'custom.policy.json');
  const forbidden = { id: 'ARCH-001', from: 'src/alpha.ts', to: 'src/beta.ts' };
  const scanWith = (...rules) => {
    writeFileSync(policyPath, JSON.stringify({ version: 1, rules }));
    return json(project, '--policy', 'custom.policy.json');
  };
  const legacy = scanWith(forbidden);
  assert.equal(legacy.status, 1);
  assert.deepEqual(
    legacy.report.findings.map(({ ruleId }) => ruleId),
    ['ARCH-001', 'ARCH-001'],
  );
  assert.deepEqual(Object.keys(legacy.report.findings[0]).sort(), [
    'kind',
    'message',
    'ruleId',
    'source',
    'specifier',
    'target',
  ]);
  const both = scanWith({ id: 'ARCH-002' }, forbidden);
  assert.equal(both.status, 1);
  assert.deepEqual(
    both.report.findings.map(({ ruleId }) => ruleId),
    ['ARCH-001', 'ARCH-001', 'ARCH-002', 'ARCH-002'],
  );
  assert.deepEqual(
    both.report.findings.filter(({ ruleId }) => ruleId === 'ARCH-001'),
    legacy.report.findings,
  );

  const disabled = scanWith({ id: 'ARCH-002', enabled: false });
  assert.equal(disabled.status, 0);
  assert.deepEqual(disabled.report.findings, []);
  const value = json(project, '--policy', 'value.policy.json');
  assert.equal(value.status, 0);
  assert.deepEqual(value.report.findings, []);
  const type = scanWith({ id: 'ARCH-002', dependencyKind: 'type' });
  assert.equal(type.status, 1);
  assert.deepEqual(
    type.report.findings.map(({ files }) => files),
    [['src/self.ts']],
  );
  const invalid = scanWith({ id: 'ARCH-002', dependencyKind: 'both' });
  assert.equal(invalid.status, 2);
  assert.equal(invalid.report.diagnostics[0].code, 'INVALID_POLICY');
});

test('CLI retains cycle findings when blocking diagnostics require exit 2', () => {
  const project = fixture('circular-project');
  const before = snapshot(project);
  const result = json(project, '--tsconfig', 'tsconfig.incomplete.json');
  assert.equal(result.status, 2);
  assert.equal(result.report.status, 'incomplete');
  assert.deepEqual(result.report.findings, json(project).report.findings);
  assert.equal(result.report.diagnostics[0].code, 'UNRESOLVED_IMPORT');
  assert.deepEqual(snapshot(project), before);
});

test('CLI validates an Angular/Nx workspace in text and JSON without changing its files', (t) => {
  const project = prepareAngularNxFixture();
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const projectNames = readdirSync(project, {
    recursive: true,
    withFileTypes: true,
  })
    .filter((entry) => entry.isFile() && entry.name === 'project.json')
    .map(
      (entry) =>
        JSON.parse(readFileSync(join(entry.parentPath, entry.name), 'utf8'))
          .name,
    )
    .sort();
  assert.deepEqual(projectNames, [
    'backoffice',
    'orders-application',
    'orders-domain',
    'orders-infrastructure',
    'shared-ui',
    'storefront',
  ]);
  const before = snapshot(project);
  const clean = json(project);
  assert.equal(clean.status, 0);
  assert.deepEqual(clean.report, {
    schemaVersion: 1,
    status: 'complete',
    findings: [],
    diagnostics: [],
  });
  const cleanText = cli(project);
  assert.equal(cleanText.status, 0);
  assert.equal(cleanText.stdout, 'Analysis complete. 0 blocking finding(s).\n');
  assert.equal(cleanText.stderr, '');

  const regressions = ['--tsconfig', 'tsconfig.regressions.json'];
  const rejected = json(project, ...regressions);
  assert.equal(rejected.status, 1);
  assert.equal(rejected.report.status, 'complete');
  assert.deepEqual(rejected.report.diagnostics, []);
  const forbidden = rejected.report.findings.filter(
    ({ ruleId }) => ruleId === 'ARCH-001',
  );
  assert.deepEqual(
    forbidden.map(({ kind, source, target, specifier }) => [
      kind,
      source.file,
      target,
      specifier,
    ]),
    [
      [
        'type',
        'libs/orders/domain/regressions/legacy-order.ts',
        'libs/orders/infrastructure/regressions/index.ts',
        '@fixture/orders-infrastructure/regression',
      ],
      [
        'value',
        'libs/orders/domain/regressions/legacy-store.ts',
        'libs/orders/infrastructure/src/index.ts',
        '@fixture/orders-infrastructure',
      ],
    ],
  );
  const cycles = rejected.report.findings.filter(
    ({ ruleId }) => ruleId === 'ARCH-002',
  );
  assert.deepEqual(
    cycles.map(({ cycle }) => [
      cycle[0].source.file,
      ...cycle.map(({ target }) => target),
    ]),
    [
      [
        'libs/orders/application/regressions/direct-a.ts',
        'libs/orders/application/regressions/direct-b.ts',
        'libs/orders/application/regressions/direct-a.ts',
      ],
      [
        'libs/orders/application/regressions/indirect-a.ts',
        'libs/orders/application/regressions/indirect-b.ts',
        'libs/orders/application/regressions/indirect-c.ts',
        'libs/orders/application/regressions/indirect-a.ts',
      ],
      [
        'libs/orders/domain/regressions/legacy-order.ts',
        'libs/orders/infrastructure/regressions/index.ts',
        'libs/orders/infrastructure/regressions/storage-record.ts',
        'libs/orders/domain/regressions/legacy-order.ts',
      ],
    ],
  );
  assert.deepEqual(
    cycles.map(({ cycle }) => cycle.map(({ kind }) => kind)),
    [
      ['value', 'value'],
      ['value', 'value', 'value'],
      ['type', 'type', 'type'],
    ],
  );
  for (const { source } of [
    ...forbidden,
    ...cycles.flatMap(({ cycle }) => cycle),
  ]) {
    assert.equal(source.line, 1);
    assert.ok(source.column > 1);
    assert.doesNotMatch(source.file, /\\/u);
  }
  assert.equal(json(project, ...regressions).stdout, rejected.stdout);
  const text = cli(project, ...regressions);
  assert.equal(text.status, 1);
  assert.equal(text.stderr, '');
  assert.match(text.stdout, /legacy-order\.ts:1:36 ARCH-001 type dependency/u);
  assert.match(text.stdout, /^ARCH-002 \[blocking\]/mu);
  assert.match(text.stdout, /Analysis complete\. 5 blocking finding\(s\)/u);

  const incomplete = ['--tsconfig', 'tsconfig.incomplete.json'];
  const partial = json(project, ...incomplete);
  assert.equal(partial.status, 2);
  assert.equal(partial.report.status, 'incomplete');
  assert.deepEqual(partial.report.findings, rejected.report.findings);
  assert.deepEqual(
    partial.report.diagnostics.map(({ code, source }) => [code, source.file]),
    [['CONFIG_BLOCKED', 'libs/orders/missing/tsconfig.lib.json']],
  );
  const partialText = cli(project, ...incomplete);
  assert.equal(partialText.status, 2);
  assert.match(partialText.stderr, /CONFIG_BLOCKED/u);
  assert.match(
    partialText.stdout,
    /Analysis incomplete\. 5 blocking finding\(s\)/u,
  );
  assert.deepEqual(snapshot(project), before);
});

test('CLI reports missing Angular/Nx externals and ambiguous project ownership as incomplete', (t) => {
  const withoutExternals = prepareAngularNxFixture({ includeExternals: false });
  t.after(() => rmSync(withoutExternals, { recursive: true, force: true }));
  const before = snapshot(withoutExternals);
  const missing = json(withoutExternals);
  assert.equal(missing.status, 2);
  assert.equal(missing.report.status, 'incomplete');
  assert.deepEqual(missing.report.findings, []);
  assert.ok(
    missing.report.diagnostics.every(
      ({ code }) => code === 'UNRESOLVED_IMPORT',
    ),
  );
  assert.deepEqual(
    [
      ...new Set(missing.report.diagnostics.map(({ specifier }) => specifier)),
    ].sort(),
    ['@angular/core', '@angular/platform-browser', 'rxjs'],
  );
  assert.deepEqual(snapshot(withoutExternals), before);

  const overlapping = prepareAngularNxFixture();
  t.after(() => rmSync(overlapping, { recursive: true, force: true }));
  writeFileSync(
    join(overlapping, 'tsconfig.overlap.json'),
    JSON.stringify({
      extends: './tsconfig.base.json',
      files: ['libs/orders/domain/src/index.ts'],
      references: [{ path: './tsconfig.json' }],
    }),
  );
  const original = snapshot(overlapping);
  const result = json(overlapping, '--tsconfig', 'tsconfig.overlap.json');
  assert.equal(result.status, 2);
  assert.deepEqual(
    result.report.diagnostics.map(({ code, source }) => [code, source.file]),
    [['AMBIGUOUS_PROJECT', 'libs/orders/domain/src/index.ts']],
  );
  assert.deepEqual(snapshot(overlapping), original);
});

test('CLI reports unresolved linked Angular/Nx packages even when their target is inside the fixture', (t) => {
  const project = prepareAngularNxFixture({ includeExternals: false });
  t.after(() => rmSync(project, { recursive: true, force: true }));
  symlinkSync(
    join(project, 'external-stubs'),
    join(project, 'node_modules'),
    process.platform === 'win32' ? 'junction' : 'dir',
  );
  const before = snapshot(project);
  const result = json(project);
  assert.equal(result.status, 2);
  assert.deepEqual(result.report.findings, []);
  assert.ok(
    result.report.diagnostics.some(
      ({ code, specifier }) =>
        code === 'RESOLUTION_BLOCKED' && specifier === '@angular/core',
    ),
  );
  assert.deepEqual(snapshot(project), before);
});
