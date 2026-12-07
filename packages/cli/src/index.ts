import { parseArgs } from 'node:util';
import {
  analyzeRepository,
  createTypeScriptReader,
  parsePolicies,
  Repository,
  type Diagnostic,
  type Violation,
} from '@architecture-guardian/analyzer';

const usage =
  'Usage: guardian scan --path <repository> [--tsconfig <file>] [--policy <file>] [--format text|json]';

type Report = Readonly<{
  status: 'complete' | 'incomplete';
  findings: readonly Violation[];
  diagnostics: readonly Diagnostic[];
}>;

function displayPath(path: string): string {
  return path.replace(
    /[\u0000-\u001f\u007f-\u009f]/gu,
    (character) =>
      `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

function respond(report: Report, json: boolean): number {
  if (json) {
    process.stdout.write(
      JSON.stringify(
        {
          schemaVersion: 1,
          status: report.status,
          findings: report.findings,
          diagnostics: report.diagnostics,
        },
        null,
        2,
      ) + '\n',
    );
  } else {
    for (const violation of report.findings) {
      const { ruleId, source, target, kind } = violation;
      if (ruleId === 'ARCH-002') {
        const files = violation.files.map(displayPath).join(', ');
        process.stdout.write(
          `${ruleId} [${violation.severity}] ${violation.message}\n  Component: ${files}\n`,
        );
        for (const edge of violation.cycle) {
          const { file, line, column } = edge.source;
          process.stdout.write(
            `  ${displayPath(file)}:${line}:${column} ${edge.kind} dependency -> ${displayPath(edge.target)}\n`,
          );
        }
        continue;
      }
      process.stdout.write(
        `${displayPath(source.file)}:${source.line}:${source.column} ${ruleId} ${kind} dependency -> ${displayPath(target)}\n`,
      );
    }
    for (const { code, message, source, specifier } of report.diagnostics) {
      const location = source
        ? `${displayPath(source.file)}:${source.line}:${source.column} `
        : '';
      process.stderr.write(
        `${location}${code} ${message}${specifier === undefined ? '' : ` ${JSON.stringify(specifier)}`}\n`,
      );
    }
    process.stdout.write(
      `Analysis ${report.status}. ${report.findings.length} blocking finding(s).\n`,
    );
  }
  if (report.status === 'incomplete') return 2;
  return report.findings.length ? 1 : 0;
}

export function run(args: readonly string[]): number {
  const json = args.some(
    (arg, index) =>
      arg === '--format=json' ||
      (arg === '--format' && args[index + 1] === 'json'),
  );
  const fail = (code: string, message: string) =>
    respond(
      {
        status: 'incomplete',
        findings: [],
        diagnostics: [{ code, message, blocking: true }],
      },
      json,
    );
  if (args.join(' ') === '--help' || args.join(' ') === 'scan --help') {
    process.stdout.write(usage + '\n');
    return 0;
  }
  if (args[0] !== 'scan') return fail('INVALID_ARGUMENTS', usage);
  let values;
  try {
    values = parseArgs({
      args: args.slice(1),
      options: {
        path: { type: 'string' },
        tsconfig: { type: 'string', default: 'tsconfig.json' },
        policy: { type: 'string', default: 'guardian.policy.json' },
        format: { type: 'string', default: 'text' },
      },
    }).values;
  } catch {
    return fail('INVALID_ARGUMENTS', usage);
  }
  if (
    !values.path ||
    !values.tsconfig ||
    !values.policy ||
    (values.format !== 'text' && values.format !== 'json')
  ) {
    return fail('INVALID_ARGUMENTS', usage);
  }

  let repository: Repository;
  try {
    repository = new Repository(values.path);
  } catch {
    return fail(
      'INVALID_ROOT',
      'The repository root must be a readable local directory without symbolic links.',
    );
  }
  let policyText: string | undefined;
  try {
    policyText = repository.readText(values.policy);
  } catch {
    return fail(
      'POLICY_BLOCKED',
      'The policy file must be readable within the authorized root.',
    );
  }
  if (policyText === undefined)
    return fail('INVALID_POLICY', 'The policy file could not be found.');

  let policies;
  try {
    policies = parsePolicies(policyText);
  } catch (error) {
    return fail(
      'INVALID_POLICY',
      error instanceof Error ? error.message : 'The policy file is invalid.',
    );
  }
  try {
    return respond(
      analyzeRepository(
        createTypeScriptReader(repository),
        values.tsconfig,
        policies,
      ),
      values.format === 'json',
    );
  } catch {
    return fail(
      'SCAN_FAILED',
      'The scanner stopped before it could produce a reliable result.',
    );
  }
}
