// Drops the COPY blocks of auth tables not in `keep` from a data-only dump.
// Hosted auth is often a version ahead of the local stack, so its other
// tables (sessions, tokens, OAuth settings) may not load locally, and nobody
// needs them after a restore: everyone signs in again. In COPY text a data
// line can never be exactly `\.` (a backslash is written `\\`), so that line
// always ends a block.
export const keepAuthTables = (dump: string, keep: readonly string[]): string => {
  let skipping = false
  return dump
    .split('\n')
    .filter((line) => {
      if (skipping) {
        if (line === '\\.') skipping = false
        return false
      }
      const table = /^COPY "auth"\."([^"]+)"/.exec(line)?.[1]
      if (table !== undefined && !keep.includes(table)) {
        skipping = true
        return false
      }
      return true
    })
    .join('\n')
}
