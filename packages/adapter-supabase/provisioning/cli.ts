// The provisioning script. Run from the repo root with `pnpm provision`.
//
//   pnpm provision [--env <name>] create-shop --shop "<shop name>" --email <owner email> --name "<owner name>"
//   pnpm provision [--env <name>] add-user --tenant <shop id> --email <email> --name "<name>" --role admin|staff
//   pnpm provision [--env <name>] password-link --email <email>
//   pnpm provision [--env <name>] suspend --tenant <shop id>
//   pnpm provision [--env <name>] reactivate --tenant <shop id>
//
// --env local (the default) targets `supabase start`. Any other name reads
// .env.<name>.local in the repo root (git-ignored) with SUPABASE_URL,
// SUPABASE_SECRET_KEY and APP_URL, and asks before changing anything.
// Runs on Node's built-in TypeScript support, so imports keep their `.ts`.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { parseArgs, parseEnv } from 'node:util'
import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { createProvisioning } from './provisioning.ts'

const REPO_ROOT = resolve(import.meta.dirname, '../../..')

const EnvSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_SECRET_KEY: z.string().startsWith('sb_secret_', 'must be the secret key (sb_secret_...), not the publishable key'),
  APP_URL: z.url(),
})
type Env = z.infer<typeof EnvSchema>

const loadEnv = (name: string): Env => {
  if (name === 'local') {
    const status = JSON.parse(execFileSync('supabase', ['status', '-o', 'json'], { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })) as Record<string, string>
    return EnvSchema.parse({ SUPABASE_URL: status.API_URL, SUPABASE_SECRET_KEY: status.SECRET_KEY, APP_URL: 'http://localhost:5173' })
  }
  // Only the file counts: variables already set in the shell must not
  // redirect the script to another project.
  const file = resolve(REPO_ROOT, `.env.${name}.local`)
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    throw new Error(`Cannot read ${file}. Create it with SUPABASE_URL, SUPABASE_SECRET_KEY and APP_URL.`, { cause: error })
  }
  const parsed = EnvSchema.safeParse(parseEnv(text))
  if (!parsed.success) throw new Error(`${file}:\n${z.prettifyError(parsed.error)}`)
  return parsed.data
}

// The script's output is its result, so it goes to stdout.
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

const main = async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      env: { type: 'string', default: 'local' },
      shop: { type: 'string' },
      tenant: { type: 'string' },
      email: { type: 'string' },
      name: { type: 'string' },
      role: { type: 'string' },
    },
  })
  const command = z.enum(['create-shop', 'add-user', 'password-link', 'suspend', 'reactivate']).parse(positionals[0])
  const env = loadEnv(values.env)
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const provisioning = createProvisioning(admin, env.APP_URL)

  const describe = {
    'create-shop': `create shop "${values.shop}" with owner ${values.email}`,
    'add-user': `add ${values.role} ${values.email} to shop ${values.tenant}`,
    'password-link': `issue a set-password link for ${values.email}`,
    'suspend': `SUSPEND shop ${values.tenant}`,
    'reactivate': `reactivate shop ${values.tenant}`,
  }[command]
  if (values.env !== 'local' && !(await confirm(`[${values.env}] ${env.SUPABASE_URL}: ${describe}?`))) {
    print('Cancelled.')
    return
  }

  const printLink = (link: string) => {
    print(`Set-password link (one use, expires in about an hour; reissue with password-link):\n${link}`)
  }

  switch (command) {
    case 'create-shop': {
      const shop = await provisioning.createShop({ shopName: values.shop ?? '', ownerEmail: values.email ?? '', ownerName: values.name ?? '' })
      print(`Shop id: ${shop.tenantId}\nOwner id: ${shop.userId}`)
      printLink(shop.setPasswordLink)
      break
    }
    case 'add-user': {
      const member = await provisioning.addUser({
        tenantId: values.tenant ?? '',
        email: values.email ?? '',
        name: values.name ?? '',
        role: z.enum(['admin', 'staff']).parse(values.role),
      })
      print(`User id: ${member.userId}`)
      printLink(member.setPasswordLink)
      break
    }
    case 'password-link':
      printLink(await provisioning.setPasswordLink(values.email ?? ''))
      break
    case 'suspend':
      await provisioning.suspend(values.tenant ?? '')
      print('Suspended. Its devices stop syncing on their next attempt and keep unsynced work until reactivation.')
      break
    case 'reactivate':
      await provisioning.reactivate(values.tenant ?? '')
      print('Reactivated.')
      break
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof z.ZodError ? z.prettifyError(error) : error)
  process.exitCode = 1
})
