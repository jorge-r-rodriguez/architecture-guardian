import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
} from 'node:fs';
import { isAbsolute, join, parse, relative, resolve, sep } from 'node:path';

const excludedDirectories = new Set([
  '.git',
  '.nx',
  'node_modules',
  'dist',
  'build',
  'out-tsc',
  'coverage',
]);

function isLocalPath(path: string): boolean {
  if (/^[\\/]{2}/u.test(path)) return false;
  return (
    process.platform !== 'win32' ||
    (/^[a-z]:[\\/]/iu.test(path) &&
      !path
        .slice(3)
        .split(/[\\/]/u)
        .some((part) => /:|[. ]$/u.test(part)))
  );
}

function isMissing(error: unknown): boolean {
  const { code } = error as NodeJS.ErrnoException;
  return code === 'ENOENT' || code === 'ENOTDIR';
}

export class Repository {
  readonly root: string;

  constructor(path: string) {
    const root = resolve(path);
    if (/^[\\/]{2}/u.test(path) || !isLocalPath(root))
      throw new Error('The repository root must be a local directory.');
    const volume = parse(root).root;
    if (
      !this.inspect(
        volume,
        relative(volume, root).split(sep).join('/'),
      )?.isDirectory()
    ) {
      throw new Error(
        'The repository root must be a readable directory without symbolic links.',
      );
    }
    this.root = realpathSync.native(root);
  }

  identity(path: string): string | undefined {
    const id = relative(this.root, resolve(this.root, path));
    if (
      /^[\\/]{2}/u.test(path) ||
      !isLocalPath(resolve(this.root, path)) ||
      id === '..' ||
      id.startsWith(`..${sep}`) ||
      isAbsolute(id)
    )
      return undefined;
    return id.split(sep).join('/');
  }

  excluded(path: string): boolean {
    return (
      this.identity(path)
        ?.split('/')
        .some((part) => excludedDirectories.has(part.toLowerCase())) ?? true
    );
  }

  entries(path: string) {
    if (!this.stat(path)?.isDirectory()) return [];
    return readdirSync(resolve(this.root, path), { withFileTypes: true });
  }

  readText(path: string): string | undefined {
    const expected = this.stat(path);
    if (!expected?.isFile()) return undefined;
    const flags =
      constants.O_RDONLY |
      (constants.O_NOFOLLOW ?? 0) |
      (constants.O_NONBLOCK ?? 0);
    const handle = openSync(resolve(this.root, path), flags);
    try {
      const actual = fstatSync(handle, { bigint: true });
      if (
        !actual.isFile() ||
        actual.dev !== expected.dev ||
        actual.ino !== expected.ino
      ) {
        throw new Error('The input changed while it was being opened.');
      }
      return readFileSync(handle, 'utf8');
    } finally {
      closeSync(handle);
    }
  }

  fileExists(path: string): boolean {
    return this.stat(path)?.isFile() ?? false;
  }

  canonicalFile(path: string): string | undefined {
    if (!this.fileExists(path)) return undefined;
    const canonical = realpathSync.native(resolve(this.root, path));
    if (this.identity(canonical) === undefined) {
      throw new Error(
        'A resolved path would leave the authorized repository root.',
      );
    }
    return canonical;
  }

  directoryExists(path: string): boolean {
    return this.stat(path)?.isDirectory() ?? false;
  }

  private stat(path: string) {
    const id = this.identity(path);
    if (id === undefined)
      throw new Error('A path would leave the authorized repository root.');
    return this.inspect(this.root, id);
  }

  private inspect(base: string, id: string) {
    try {
      let path = base;
      let stat = lstatSync(path, { bigint: true });
      if (stat.isSymbolicLink())
        throw new Error('Symbolic links and junctions are excluded.');
      for (const part of id.split('/').filter(Boolean)) {
        if (!stat.isDirectory()) return undefined;
        path = join(path, part);
        stat = lstatSync(path, { bigint: true });
        if (stat.isSymbolicLink())
          throw new Error('Symbolic links and junctions are excluded.');
      }
      return stat;
    } catch (error) {
      if (isMissing(error)) return undefined;
      throw error;
    }
  }
}
