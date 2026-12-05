// The backup script. Run from the repo root with `pnpm backup`.
//
//   pnpm backup [--env <name>] [--out <dir>]   dump the data to <dir> (default ~/auto-crm-backups)
//   pnpm backup restore <file>                 replace all data in local Supabase with a dump
//
// A dump holds the rows of the public, private and auth schemas (logins with
// their password hashes), not the schema itself: that comes from
// supabase/migrations, so restore into a database at the dump's migration.
// The local restore loads only logins (auth.users, auth.identities) from auth.
// --env local (the default) dumps `supabase start`. Any other name reads
// SUPABASE_DB_URL from .env.<name>.local in the repo root (git-ignored).
// Needs Docker: the Supabase CLI runs pg_dump in a container, and the restore
// runs psql in the local database container.
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { keepAuthTables } from './dump-filter.ts'
import { loadEnvFile, REPO_ROOT } from './env-file.ts'

const EnvSchema = z.object({
  SUPABASE_DB_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'must be the postgresql:// connection string (Session pooler) with the database password' }),
})

// Far beyond any cursor a device can hold, so after a restore the server
// never hands out a server_seq that a device has already pulled past.
const SEQUENCE_JUMP = 1_000_000_000

const print = (text: string) => {
  process.stdout.write(`${text}\n`)
}

const confirm = async (question: string): Promise<boolean> => {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return (await rl.question(`${question} [y/N] `)).trim().toLowerCase() === 'y'
  } finally {
    rl.close()
  }
}

const supabase = (args: string[]) => execFileSync('supabase', args, { cwd: REPO_ROOT, stdio: 'inherit' })

const backup = (envName: string, outDir: string) => {
  const target = envName === 'local' ? [] : [`--remote=${loadEnvFile(envName, EnvSchema).SUPABASE_DB_URL}`]
  mkdirSync(outDir, { recursive: true, mode: 0o700 })
  const stamp = `${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}Z`
  const file = resolve(outDir, `${envName}-${stamp}.sql`)
  supabase(['db', 'dump', ...target, '--data-only', '--use-copy', '--schema', 'public,private,auth', '--file', file])
  // Emails and password hashes: readable by you only.
  chmodSync(file, 0o600)
  print(`Backup written: ${file} (${Math.round(statSync(file).size / 1024)} KiB)`)
}

const psql = (container: string, args: string[], input = '') =>
  execFileSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', ...args], {
    encoding: 'utf8',
    input,
    stdio: ['pipe', 'pipe', 'inherit'],
  })

const restore = async (file: string) => {
  const dump = keepAuthTables(readFileSync(file, 'utf8'), ['users', 'identities'])
  // Throws when the local stack is not running.
  execFileSync('supabase', ['status', '-o', 'json'], { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
  const projectId = /^project_id\s*=\s*"([^"]+)"/m.exec(readFileSync(resolve(REPO_ROOT, 'supabase/config.toml'), 'utf8'))?.[1]
  if (!projectId) throw new Error('No project_id in supabase/config.toml.')
  if (!(await confirm(`Replace ALL data in local Supabase with ${file}?`))) {
    print('Cancelled.')
    return
  }

  supabase(['db', 'reset', '--no-seed'])
  const container = `supabase_db_${projectId}`
  // The dump turns triggers off itself (session_replication_role = replica),
  // so rows keep their server_seq, updated_at and version as dumped.
  psql(container, ['--single-transaction', '--quiet', '--file', '-', '--command', `select setval('private.server_seq', (select last_value from private.server_seq) + ${SEQUENCE_JUMP})`], dump)
  const counts = psql(container, ['--tuples-only', '--no-align', '--field-separator', ': ', '--command', `
    select 'shops', count(*) from public.tenants
    union all select 'logins', count(*) from auth.users
    union all select 'products', count(*) from public.products
    union all select 'stock movements', count(*) from public.stock_movements
    union all select 'audit log entries', count(*) from public.audit_log`])
  print(`Restored:\n${counts.trim()}`)
}

const main = async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      env: { type: 'string' },
      out: { type: 'string', default: resolve(homedir(), 'auto-crm-backups') },
    },
  })
  if (positionals[0] === 'restore') {
    if (values.env !== undefined) throw new Error('restore only targets local Supabase; it takes no --env.')
    await restore(resolve(z.string({ error: 'Usage: pnpm backup restore <file>' }).parse(positionals[1])))
    return
  }
  if (positionals.length > 0) throw new Error(`Unknown command: ${positionals.join(' ')}`)
  backup(values.env ?? 'local', resolve(values.out))
}

main().catch((error: unknown) => {
  if (error instanceof Error && 'code' in error && error.code === 'ENOENT' && 'path' in error && error.path === 'docker') {
    console.error('docker was not found on PATH. With Docker Desktop on a Mac it is in ~/.docker/bin.')
  } else {
    console.error(error instanceof z.ZodError ? z.prettifyError(error) : error)
  }
  process.exitCode = 1
})
