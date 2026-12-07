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
