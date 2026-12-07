import { isBuiltin } from 'node:module';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';
import type { ReadDependencies } from '../application/analyze.js';
import type {
  Dependency,
  DependencyKind,
  Diagnostic,
  Evidence,
} from '../domain/model.js';
import { compareEvidence, compareText } from '../domain/ordering.js';
import { Repository } from './repository.js';

type DirectoryEntries = { files: string[]; directories: string[] };

// The compiler's own matcher preserves TypeScript include/exclude semantics
// while all enumeration stays inside our host. This runtime API is pinned by
// the analyzer's exact TypeScript version and exercised by integration tests.
const { matchFiles } = ts as typeof ts & {
  matchFiles(
    path: string,
    extensions: readonly string[],
    excludes: readonly string[] | undefined,
    includes: readonly string[] | undefined,
    caseSensitive: boolean,
    cwd: string,
    depth: number | undefined,
    entries: (path: string) => DirectoryEntries,
    realpath: (path: string) => string,
  ): string[];
};

const isTypeScript = (path: string) => /\.(?:[cm]?ts|tsx)$/iu.test(path);
type Import = {
  literal: ts.StringLiteralLike;
  kinds: readonly DependencyKind[];
};

function namedKinds(
  specifiers: readonly (ts.ImportSpecifier | ts.ExportSpecifier)[],
): DependencyKind[] {
  const kinds = new Set<DependencyKind>();
  for (const specifier of specifiers)
    kinds.add(specifier.isTypeOnly ? 'type' : 'value');
  return kinds.size ? [...kinds] : ['value'];
}

function staticImport(node: ts.Node): Import | undefined {
  if (
    ts.isImportDeclaration(node) &&
    ts.isStringLiteralLike(node.moduleSpecifier)
  ) {
    const clause = node.importClause;
    if (clause?.isTypeOnly)
      return { literal: node.moduleSpecifier, kinds: ['type'] };
    const bindings = clause?.namedBindings;
    const kinds =
      bindings && ts.isNamedImports(bindings)
        ? namedKinds(bindings.elements)
        : ['value' as const];
    if (clause?.name && !kinds.includes('value')) kinds.push('value');
    return { literal: node.moduleSpecifier, kinds };
  }
  if (
    ts.isExportDeclaration(node) &&
    node.moduleSpecifier &&
    ts.isStringLiteralLike(node.moduleSpecifier)
  ) {
    const kinds = node.isTypeOnly
      ? ['type' as const]
      : node.exportClause && ts.isNamedExports(node.exportClause)
        ? namedKinds(node.exportClause.elements)
        : ['value' as const];
    return { literal: node.moduleSpecifier, kinds };
  }
  if (
    ts.isImportTypeNode(node) &&
    ts.isLiteralTypeNode(node.argument) &&
    ts.isStringLiteralLike(node.argument.literal)
  ) {
    return { literal: node.argument.literal, kinds: ['type'] };
  }
  return undefined;
}

function isUnsupported(node: ts.Node): boolean {
  if (
    ts.isImportEqualsDeclaration(node) &&
    ts.isExternalModuleReference(node.moduleReference)
  )
    return true;
  if (!ts.isCallExpression(node)) return false;
  const callee = node.expression;
  if (callee.kind === ts.SyntaxKind.ImportKeyword) return true;
  if (ts.isIdentifier(callee)) return callee.text === 'require';
  if (
    !ts.isPropertyAccessExpression(callee) &&
    !ts.isElementAccessExpression(callee)
  )
    return false;
  if (
    ts.isIdentifier(callee.expression) &&
    callee.expression.text === 'require'
  )
    return true;
  return ts.isPropertyAccessExpression(callee)
    ? callee.name.text === 'require'
    : ts.isStringLiteralLike(callee.argumentExpression) &&
        callee.argumentExpression.text === 'require';
}

export function createTypeScriptReader(
  repository: Repository,
): ReadDependencies {
  return (configPath) => {
    const diagnostics: Diagnostic[] = [];
    const dependencies: Dependency[] = [];
    const files = new Map<
      string,
      { path: string; options: ts.CompilerOptions }
    >();
    const configs = new Set<string>();
    const activeConfigs = new Set<string>();
    let blockedProbe = false;

    function report(
      code: string,
      message: string,
      source?: Evidence,
      specifier?: string,
    ) {
      diagnostics.push({
        code,
        message,
        ...(source && { source }),
        ...(specifier !== undefined && { specifier }),
        blocking: true,
      });
    }

    function probe<T>(path: string, read: () => T, fallback: T): T {
      if (repository.identity(path) === undefined) return fallback;
      try {
        return read();
      } catch {
        blockedProbe = true;
        return fallback;
      }
    }

    const host: ts.ModuleResolutionHost = {
      fileExists: (path) =>
        probe(path, () => repository.fileExists(path), false),
      directoryExists: (path) =>
        probe(path, () => repository.directoryExists(path), false),
      readFile: (path) =>
        probe(path, () => repository.readText(path), undefined),
      getCurrentDirectory: () => repository.root,
      useCaseSensitiveFileNames: ts.sys.useCaseSensitiveFileNames,
    };

    function scanEntries(path: string): DirectoryEntries {
      const entries: DirectoryEntries = { files: [], directories: [] };
      if (repository.identity(path) === undefined) {
        report(
          'DISCOVERY_BLOCKED',
          'TypeScript source discovery would leave the authorized root.',
        );
        return entries;
      }
      if (repository.excluded(path)) return entries;
      try {
        for (const entry of repository.entries(path)) {
          if (repository.excluded(resolve(path, entry.name))) continue;
          if (entry.isFile() || entry.isSymbolicLink())
            entries.files.push(entry.name);
          if (entry.isDirectory() || entry.isSymbolicLink())
            entries.directories.push(entry.name);
        }
      } catch {
        report(
          'DISCOVERY_BLOCKED',
          'A source directory could not be enumerated within the repository.',
        );
      }
      return entries;
    }

    function readConfig(path: string) {
      const requestedId = repository.identity(path);
      if (
        requestedId === undefined ||
        !requestedId.toLowerCase().endsWith('.json') ||
        repository.excluded(path)
      ) {
        report(
          'CONFIG_BLOCKED',
          'A TypeScript project configuration is outside the permitted JSON paths.',
        );
        return;
      }
      const requestedEvidence = { file: requestedId, line: 1, column: 1 };
      blockedProbe = false;
      const canonical = probe(
        path,
        () => repository.canonicalFile(path),
        undefined,
      );
      if (!canonical) {
        report(
          'CONFIG_BLOCKED',
          'A TypeScript project configuration is missing, unreadable, or linked.',
          requestedEvidence,
        );
        return;
      }
      path = canonical;
      const id = repository.identity(path)!;
      if (activeConfigs.has(id)) {
        report(
          'CONFIG_CYCLE',
          'TypeScript project references must be acyclic.',
          { file: id, line: 1, column: 1 },
        );
        return;
      }
      if (configs.has(id)) return;
      configs.add(id);
      activeConfigs.add(id);

      const configEvidence = { file: id, line: 1, column: 1 };
      const configError = (error: ts.Diagnostic) =>
        report(
          `TS${error.code}`,
          'TypeScript could not use this project configuration.',
          configEvidence,
        );
      blockedProbe = false;
      const parsed = ts.getParsedCommandLineOfConfigFile(
        path,
        {},
        {
          useCaseSensitiveFileNames: ts.sys.useCaseSensitiveFileNames,
          fileExists: host.fileExists,
          readFile: (file) =>
            file.toLowerCase().endsWith('.json')
              ? host.readFile(file)
              : undefined,
          getCurrentDirectory: () => repository.root,
          onUnRecoverableConfigFileDiagnostic: configError,
          readDirectory: (directory, extensions, excludes, includes, depth) =>
            matchFiles(
              directory,
              extensions ?? [],
              excludes,
              includes,
              ts.sys.useCaseSensitiveFileNames,
              repository.root,
              depth,
              scanEntries,
              (entry) => entry,
            ),
        },
      );
      if (blockedProbe) {
        report(
          'CONFIG_BLOCKED',
          'A TypeScript configuration requires an unreadable or linked path.',
          configEvidence,
        );
      }
      if (parsed) {
        for (const error of parsed.errors) configError(error);
        const { baseUrl, rootDirs } = parsed.options;
        const pathsBase =
          baseUrl ??
          (parsed.options as ts.CompilerOptions & { pathsBasePath?: string })
            .pathsBasePath ??
          dirname(path);
        const resolutionPaths = [
          ...[baseUrl, ...(rootDirs ?? [])].filter(
            (value) => value !== undefined,
          ),
          ...Object.values(parsed.options.paths ?? {}).flatMap((values) =>
            values.map((value) => resolve(pathsBase, value)),
          ),
        ];
        if (
          resolutionPaths.some(
            (entry) => repository.identity(entry) === undefined,
          )
        ) {
          report(
            'CONFIG_BLOCKED',
            'A TypeScript resolution path leaves the authorized root.',
            configEvidence,
          );
        }
        for (const file of parsed.fileNames.sort(compareText)) {
          if (!isTypeScript(file)) continue;
          const canonical = probe(
            file,
            () => repository.canonicalFile(file),
            undefined,
          );
          const fileId = canonical && repository.identity(canonical);
          if (!fileId || repository.excluded(fileId)) {
            report(
              'SOURCE_BLOCKED',
              'TypeScript selected a source file outside the permitted scope.',
              configEvidence,
            );
          } else if (files.has(fileId)) {
            report(
              'AMBIGUOUS_PROJECT',
              'A source file belongs to more than one selected configuration.',
              { file: fileId, line: 1, column: 1 },
            );
          } else {
            files.set(fileId, { path: canonical!, options: parsed.options });
          }
        }
        for (const ref of parsed.projectReferences ?? [])
          readConfig(ts.resolveProjectReferencePath(ref));
      }
      activeConfigs.delete(id);
    }

    if (repository.identity(configPath) === undefined) {
      report(
        'CONFIG_BLOCKED',
        'The TypeScript configuration leaves the authorized root.',
      );
    } else {
      readConfig(resolve(repository.root, configPath));
    }
    if (!files.size && !diagnostics.length)
      report(
        'NO_SOURCES',
        'The selected projects contain no TypeScript sources.',
      );

    // Include statically referenced local TypeScript files even when the
    // importing project's include pattern did not list them as root files.
    for (const [id, { path, options }] of files) {
      const text = probe(path, () => repository.readText(path), undefined);
      if (text === undefined) {
        report(
          'SOURCE_BLOCKED',
          'A TypeScript source could not be read within the repository.',
          { file: id, line: 1, column: 1 },
        );
        continue;
      }
      blockedProbe = false;
      const source = ts.createSourceFile(
        path,
        text,
        {
          languageVersion: ts.ScriptTarget.Latest,
          impliedNodeFormat: ts.getImpliedNodeFormatForFile(
            path,
            undefined,
            host,
            options,
          ),
        },
        true,
      );
      const at = (offset: number): Evidence => {
        const { line, character } =
          source.getLineAndCharacterOfPosition(offset);
        return { file: id, line: line + 1, column: character + 1 };
      };
      if (blockedProbe)
        report(
          'SOURCE_BLOCKED',
          'Module format requires an unreadable or linked path.',
          at(0),
        );
      const parsed = source as ts.SourceFile & {
        parseDiagnostics: readonly ts.Diagnostic[];
      };
      for (const error of parsed.parseDiagnostics) {
        report(
          `TS${error.code}`,
          'TypeScript encountered a source syntax error.',
          at(error.start ?? 0),
        );
      }
      for (const ref of [
        ...source.referencedFiles,
        ...source.typeReferenceDirectives,
      ]) {
        report(
          'UNSUPPORTED_IMPORT',
          'Triple-slash dependency references are outside the supported scan.',
          at(ref.pos),
          ref.fileName,
        );
      }

      const stack: ts.Node[] = [source];
      while (stack.length) {
        const node = stack.pop()!;
        const item = staticImport(node);
        if (item) {
          const { literal, kinds } = item;
          const specifier = literal.text;
          const evidence = at(literal.getStart(source));
          blockedProbe = false;
          const escapesRoot =
            /^[\\/]{2}/u.test(specifier) ||
            (ts.isExternalModuleNameRelative(specifier) &&
              repository.identity(resolve(dirname(path), specifier)) ===
                undefined);
          const resolved = escapesRoot
            ? undefined
            : ts.resolveModuleName(
                specifier,
                path,
                options,
                host,
                undefined,
                undefined,
                ts.getModeForUsageLocation(source, literal, options),
              ).resolvedModule;
          const targetPath =
            resolved &&
            probe(
              resolved.resolvedFileName,
              () => repository.canonicalFile(resolved.resolvedFileName),
              undefined,
            );
          const targetId =
            targetPath === undefined
              ? undefined
              : repository.identity(targetPath);
          let target: Dependency['target'] = { kind: 'unresolved' };
          if (escapesRoot || blockedProbe) {
            report(
              'RESOLUTION_BLOCKED',
              'Dependency resolution encountered an unreadable or linked path.',
              evidence,
              specifier,
            );
          }
          if (
            targetId
              ?.split('/')
              .some((part) => part.toLowerCase() === 'node_modules') ||
            (!resolved && isBuiltin(specifier))
          ) {
            target = { kind: 'external' };
          } else if (
            targetPath !== undefined &&
            targetId !== undefined &&
            isTypeScript(targetId) &&
            !repository.excluded(targetPath)
          ) {
            target = { kind: 'internal', path: targetId };
            const existing = files.get(targetId);
            if (!existing) files.set(targetId, { path: targetPath, options });
          } else {
            report(
              'UNRESOLVED_IMPORT',
              'The import could not be resolved to a supported dependency within the authorized scope.',
              evidence,
              specifier,
            );
          }
          for (const kind of kinds)
            dependencies.push({ kind, specifier, source: evidence, target });
        } else if (isUnsupported(node)) {
          report(
            'UNSUPPORTED_IMPORT',
            'Dynamic imports and CommonJS dependency calls are outside the supported scan.',
            at(node.getStart(source)),
          );
        }
        ts.forEachChild(node, (child) => {
          stack.push(child);
        });
      }
    }

    return {
      graph: {
        files: [...files.keys()].sort(compareText).map((path) => ({ path })),
        dependencies: dependencies.sort(
          (a, b) =>
            compareEvidence(a.source, b.source) || compareText(a.kind, b.kind),
        ),
      },
      diagnostics,
    };
  };
}
