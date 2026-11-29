// Comparing version numbers, for the update check.

/** "0.10.1" > "0.9.3"; anything after a dash (0.3.0-beta) counts as older than the plain number. */
export function newer(a: string, b: string): boolean {
  const parse = (v: string): [number[], boolean] => {
    const [main, pre] = v.replace(/^v/i, '').split('-', 2)
    return [main.split('.').map((n) => Number.parseInt(n, 10) || 0), Boolean(pre)]
  }
  const [x, xPre] = parse(a)
  const [y, yPre] = parse(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d) return d > 0
  }
  return !xPre && yPre
}
