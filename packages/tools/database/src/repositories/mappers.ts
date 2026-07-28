export function isoOrUndefined(date: Date | undefined | null): string | undefined {
  return date ? date.toISOString() : undefined;
}

export function idOf(value: { toString(): string } | undefined | null): string | undefined {
  return value ? value.toString() : undefined;
}

export function idsOf(values: Array<{ toString(): string }>): string[] {
  return values.map((v) => v.toString());
}
