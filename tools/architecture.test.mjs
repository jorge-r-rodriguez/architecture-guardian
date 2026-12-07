import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../packages/', import.meta.url));

function layer(file) {
  const [pkg, source, directory] = relative(root, file).split(sep);
  if (source !== 'src') return undefined;
  if (pkg === 'cli') return 'cli';
  return pkg === 'analyzer' ? directory : undefined;
}

const inward = {
  domain: ['domain'],
  application: ['application', 'domain'],
  infrastructure: ['infrastructure', 'application', 'domain'],
  'index.ts': ['infrastructure', 'application', 'domain'],
  cli: ['cli'],
};

function allowed(file, specifier) {
  const from = layer(file);
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const target = resolve(dirname(file), specifier.replace(/\.js$/u, '.ts'));
    return inward[from]?.includes(layer(target)) ?? false;
  }
  if (from === 'infrastructure')
    return ['typescript', 'node:fs', 'node:module', 'node:path'].includes(
      specifier,
    );
  if (from === 'cli')
    return ['@architecture-guardian/analyzer', 'node:util'].includes(specifier);
  return false;
}

test('repository sources respect the layer dependency direction', () => {
  const files = ['analyzer', 'cli'].flatMap((pkg) =>
    readdirSync(resolve(root, pkg, 'src'), { recursive: true })
      .filter((name) => /\.ts$/u.test(name))
      .map((name) => resolve(root, pkg, 'src', name)),
  );
  assert.ok(files.length > 0);
  for (const file of files) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    const inspect = (node) => {
      let specifier;
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
        specifier = node.moduleSpecifier;
      if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
        specifier = node.argument.literal;
      if (specifier) {
        assert.ok(
          ts.isStringLiteralLike(specifier) && allowed(file, specifier.text),
          `${relative(root, file)} cannot import ${specifier.getText(source)}`,
        );
      }
      assert.equal(
        ts.isImportEqualsDeclaration(node) &&
          ts.isExternalModuleReference(node.moduleReference),
        false,
      );
      if (ts.isCallExpression(node)) {
        assert.notEqual(
          node.expression.kind,
          ts.SyntaxKind.ImportKeyword,
          'Use an explicit static import for layer checking',
        );
        assert.doesNotMatch(
          node.expression.getText(source),
          /(?:^|\.)require(?:\.|$)/u,
        );
      }
      ts.forEachChild(node, inspect);
    };
    assert.equal(
      source.referencedFiles.length + source.typeReferenceDirectives.length,
      0,
    );
    inspect(source);
  }
});

test('the boundary matrix rejects reverse, platform, and deep package imports', () => {
  const source = (path) => resolve(root, path);
  assert.equal(
    allowed(source('analyzer/src/domain/model.ts'), 'node:fs'),
    false,
  );
  assert.equal(
    allowed(
      source('analyzer/src/domain/model.ts'),
      '../infrastructure/repository.js',
    ),
    false,
  );
  assert.equal(
    allowed(source('analyzer/src/application/analyze.ts'), 'typescript'),
    false,
  );
  assert.equal(
    allowed(
      source('cli/src/index.ts'),
      '@architecture-guardian/analyzer/src/domain/model.js',
    ),
    false,
  );
  assert.equal(
    allowed(source('cli/src/index.ts'), '@architecture-guardian/analyzer'),
    true,
  );
});

test('domain and application compile without Node or other ambient platform types', () => {
  const files = ['domain', 'application'].flatMap((directory) => {
    const source = resolve(root, 'analyzer', 'src', directory);
    return readdirSync(source, { recursive: true })
      .filter((name) => /\.ts$/u.test(name))
      .map((name) => resolve(source, name));
  });
  const program = ts.createProgram(files, {
    module: ts.ModuleKind.NodeNext,
    target: ts.ScriptTarget.ES2022,
    lib: ['lib.es2022.d.ts'],
    types: [],
    strict: true,
    noEmit: true,
  });
  const diagnostics = ts.getPreEmitDiagnostics(program);
  assert.equal(
    diagnostics.length,
    0,
    diagnostics
      .map(({ messageText }) =>
        ts.flattenDiagnosticMessageText(messageText, '\n'),
      )
      .join('\n'),
  );
});
