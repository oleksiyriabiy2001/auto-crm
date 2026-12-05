import { describe, expect, it } from 'vitest'
import { keepAuthTables } from './dump-filter.ts'

const dump = [
  'SET session_replication_role = replica;',
  'COPY "auth"."users" ("id", "email") FROM stdin;',
  'u1\towner@example.com',
  '\\.',
  'COPY "auth"."custom_oauth_providers" ("id", "client_auth_method") FROM stdin;',
  'p1\tbasic',
  '\\.',
  'COPY "auth"."sessions" ("id") FROM stdin;',
  '\\.',
  'COPY "public"."products" ("id", "name") FROM stdin;',
  'x1\tFilter \\\\. oil',
  '\\.',
  'SELECT pg_catalog.setval(\'"private"."server_seq"\', 32, true);',
].join('\n')

describe('keepAuthTables', () => {
  it('keeps only the named auth tables and everything outside auth', () => {
    expect(keepAuthTables(dump, ['users', 'identities'])).toBe([
      'SET session_replication_role = replica;',
      'COPY "auth"."users" ("id", "email") FROM stdin;',
      'u1\towner@example.com',
      '\\.',
      'COPY "public"."products" ("id", "name") FROM stdin;',
      'x1\tFilter \\\\. oil',
      '\\.',
      'SELECT pg_catalog.setval(\'"private"."server_seq"\', 32, true);',
    ].join('\n'))
  })
})
