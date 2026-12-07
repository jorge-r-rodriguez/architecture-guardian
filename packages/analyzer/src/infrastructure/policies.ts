import type { Policy } from '../domain/model.js';

const patternSegment = /^(?:\*\*?|[^*?\[\]{}\\:\u0000-\u001f]+)$/u;

function isPattern(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value
      .split('/')
      .every(
        (part) => part !== '.' && part !== '..' && patternSegment.test(part),
      )
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parsePolicies(text: string): readonly Policy[] {
  let document: unknown;
  try {
    document = JSON.parse(text.replace(/^\uFEFF/u, ''));
  } catch {
    throw new Error('The policy file must contain valid JSON.');
  }
  if (
    !isRecord(document) ||
    document.version !== 1 ||
    !Array.isArray(document.rules) ||
    document.rules.length === 0 ||
    Object.keys(document).length !== 2
  ) {
    throw new Error(
      'The policy file must contain version 1 and a non-empty rules array.',
    );
  }
  let circularConfigured = false;
  return document.rules.map((rule: unknown, index: number): Policy => {
    if (isRecord(rule) && rule.id === 'ARCH-002') {
      if (circularConfigured)
        throw new Error('ARCH-002 can be configured only once.');
      circularConfigured = true;
      const { enabled = true, dependencyKind = 'all' } = rule;
      if (
        typeof enabled !== 'boolean' ||
        (dependencyKind !== 'all' &&
          dependencyKind !== 'value' &&
          dependencyKind !== 'type') ||
        Object.keys(rule).some(
          (key) =>
            key !== 'id' && key !== 'enabled' && key !== 'dependencyKind',
        )
      ) {
        throw new Error(
          `Rule ${index + 1} must use a boolean enabled and dependencyKind all, value, or type when specified.`,
        );
      }
      return { id: rule.id, enabled, dependencyKind };
    }
    if (
      !isRecord(rule) ||
      rule.id !== 'ARCH-001' ||
      !isPattern(rule.from) ||
      !isPattern(rule.to) ||
      Object.keys(rule).length !== 3
    ) {
      throw new Error(
        `Rule ${index + 1} must contain ARCH-001 and valid from/to path patterns.`,
      );
    }
    return { id: rule.id, from: rule.from, to: rule.to };
  });
}
