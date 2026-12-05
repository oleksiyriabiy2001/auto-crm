import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseEnv } from 'node:util'
import { z } from 'zod'

export const REPO_ROOT = resolve(import.meta.dirname, '../../..')

// Reads .env.<name>.local in the repo root (git-ignored) and validates it.
// Only the file counts: variables already set in the shell must not redirect
// a script to another project.
export const loadEnvFile = <T extends z.ZodType>(name: string, schema: T): z.infer<T> => {
  const file = resolve(REPO_ROOT, `.env.${name}.local`)
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    throw new Error(`Cannot read ${file}.`, { cause: error })
  }
  const parsed = schema.safeParse(parseEnv(text))
  if (!parsed.success) throw new Error(`${file}:\n${z.prettifyError(parsed.error)}`)
  return parsed.data
}
