import {
  cpSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const source = fileURLToPath(new URL('.', import.meta.url));

export function prepareAngularNxFixture({ includeExternals = true } = {}) {
  const root = mkdtempSync(
    join(realpathSync(tmpdir()), 'guardian-angular-nx-'),
  );
  try {
    cpSync(source, root, {
      recursive: true,
      filter: (path) =>
        !['.nx', 'dist', 'node_modules'].includes(basename(path)),
    });
    for (const entry of readdirSync(root, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (
        entry.isFile() &&
        ['project.fixture.json', 'package.fixture.json'].includes(entry.name)
      ) {
        renameSync(
          join(entry.parentPath, entry.name),
          join(entry.parentPath, entry.name.replace('.fixture', '')),
        );
      }
    }
    if (includeExternals) {
      cpSync(join(source, 'external-stubs'), join(root, 'node_modules'), {
        recursive: true,
      });
    }
    return root;
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  console.log(prepareAngularNxFixture());
}
