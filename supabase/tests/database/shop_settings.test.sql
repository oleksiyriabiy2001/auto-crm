-- SET-1: public.push applies settings.update for admins and super admins, last
-- write wins per field, the table's checks refuse bad values, edits are
-- audited, and pull sends each shop only its own settings.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- ---------------------------------------------------------------------------
-- Fixtures: shop A with a super admin, an admin and a staff member; shop B
-- with an admin. Both settings rows exist, as provision_shop leaves them.

create schema tests;
grant usage on schema tests to authenticated;

create function tests.outcome(p_operation jsonb) returns text language sql as $$
  select coalesce(r ->> 'reason', r ->> 'status')
  from (select public.push(jsonb_build_array(p_operation)) -> 'results' -> 0 as r) result
$$;

-- A settings.update of shop A, based on version 1 unless told otherwise.
create function tests.edit(p_changes jsonb, p_id uuid default 'aaaaaaaa-0000-4000-8000-000000000000', p_base_version integer default 1)
returns jsonb language sql as $$
  select jsonb_build_object(
    'id', gen_random_uuid(),
    'type', 'settings.update',
    'payload', jsonb_build_object('id', p_id, 'changes', p_changes),
    'clientTimestamp', '2026-12-12T10:00:00Z',
    'deviceId', 'dddddddd-0000-4000-8000-000000000001'
  ) || case when p_base_version is null then '{}'::jsonb else jsonb_build_object('baseVersion', p_base_version) end
$$;

-- Shop A's settings as pulled by the current user (null if not received).
create function tests.pulled_settings() returns jsonb language sql as $$
  select public.pull(null) -> 'changes' -> 'shopSettings' -> 0
$$;

insert into public.tenants (id, name) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'Shop A'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'Shop B');

insert into public.shop_settings (id, tenant_id, display_name) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000000', 'Shop A'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000000', 'Shop B');

insert into public.profiles (id, display_name) values
  ('aaaaaaaa-0000-4000-8000-00000000a001', 'A admin'),
  ('aaaaaaaa-0000-4000-8000-00000000a002', 'A staff'),
  ('aaaaaaaa-0000-4000-8000-00000000a003', 'A owner'),
  ('bbbbbbbb-0000-4000-8000-00000000b001', 'B admin');

insert into public.memberships (tenant_id, user_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a002', 'staff'),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a003', 'super_admin'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'bbbbbbbb-0000-4000-8000-00000000b001', 'admin');

set local role authenticated;

-- ---------------------------------------------------------------------------
-- Admin edits: accepted, per field, version bumped.

set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000a001';

select is(tests.outcome(tests.edit(jsonb_build_object(
  'displayName', 'Автозапчастини на Лесі',
  'legalName', 'ФОП Іваненко Іван Іванович',
  'taxId', '1234567890',
  'iban', 'UA213223130000026007233566001',
  'defaultMinStock', 2.5
))), 'accepted', 'an admin can edit the settings');

select is(
  (select row(display_name, legal_name, tax_id, iban, default_min_stock, version)::text from public.shop_settings
   where id = 'aaaaaaaa-0000-4000-8000-000000000000'),
  row('Автозапчастини на Лесі', 'ФОП Іваненко Іван Іванович', '1234567890', 'UA213223130000026007233566001', 2.5::numeric(12, 3), 2)::text,
  'the edit is stored and the version goes up by one'
);

select is(tests.outcome(tests.edit('{"phone": "+380 44 000 00 00", "email": "shop@example.com"}')),
  'accepted', 'an edit based on an older version still applies (last write wins)');
select is(
  (select row(display_name, phone, email, version)::text from public.shop_settings
   where id = 'aaaaaaaa-0000-4000-8000-000000000000'),
  row('Автозапчастини на Лесі', '+380 44 000 00 00', 'shop@example.com', 3)::text,
  'fields the edit leaves out keep their values'
);

select is(tests.outcome(tests.edit('{"legalName": null, "defaultMinStock": null}')),
  'accepted', 'an optional field can be cleared');
select is(
  (select row(legal_name, default_min_stock)::text from public.shop_settings where id = 'aaaaaaaa-0000-4000-8000-000000000000'),
  row(null::text, null::numeric)::text,
  'a cleared field is null'
);

select is(tests.outcome(tests.edit('{"taxId": "12345678"}')), 'accepted', 'an 8-digit ЄДРПОУ is a valid tax ID');

-- ---------------------------------------------------------------------------
-- Bad operations and bad values: invalidPayload, nothing written.

select is(tests.outcome(tests.edit('{"phone": "1"}', p_base_version => null)),
  'invalidPayload', 'an edit needs a base version');
select is(tests.outcome(tests.edit('{}')), 'invalidPayload', 'an edit must change something');
select is(tests.outcome(tests.edit('{"iban": "UA213223130000026007233566002"}')),
  'invalidPayload', 'an IBAN with a wrong checksum is refused');
select is(tests.outcome(tests.edit('{"iban": "UA21 3223 1300 0002 6007 2335 6600 1"}')),
  'invalidPayload', 'an IBAN with spaces is refused');
select is(tests.outcome(tests.edit('{"iban": "DE89370400440532013000"}')),
  'invalidPayload', 'a foreign IBAN is refused');
select is(tests.outcome(tests.edit('{"taxId": "123456789"}')), 'invalidPayload', 'a 9-digit tax ID is refused');
select is(tests.outcome(tests.edit('{"email": "shop@"}')), 'invalidPayload', 'a malformed email is refused');
select is(tests.outcome(tests.edit('{"defaultMinStock": -1}')), 'invalidPayload', 'a negative threshold is refused');
select is(tests.outcome(tests.edit('{"defaultMinStock": 1.2345}')),
  'invalidPayload', 'a threshold with four decimals is refused');
select is(tests.outcome(tests.edit('{"displayName": " "}')), 'invalidPayload', 'the shop name cannot be blank');
select is(tests.outcome(tests.edit('{"displayName": null}')), 'invalidPayload', 'the shop name cannot be removed');
select is(tests.outcome(tests.edit('{"phone": " "}')), 'invalidPayload', 'an optional text cannot be blank');
select is(
  (select row(phone, email, tax_id, iban, version)::text from public.shop_settings where id = 'aaaaaaaa-0000-4000-8000-000000000000'),
  row('+380 44 000 00 00', 'shop@example.com', '12345678', 'UA213223130000026007233566001', 5)::text,
  'refused edits change nothing'
);

-- ---------------------------------------------------------------------------
-- Audit: each edit keeps old and new values in camelCase.

select is(
  (select changes from public.audit_log
   where entity = 'shop_settings' and entity_id = 'aaaaaaaa-0000-4000-8000-000000000000'
     and changes ? 'phone'),
  '{"phone": {"old": null, "new": "+380 44 000 00 00"}, "email": {"old": null, "new": "shop@example.com"}}'::jsonb,
  'an edit is audited field by field, old and new'
);
select is(
  (select count(*)::integer from public.audit_log where entity = 'shop_settings' and action = 'update'
   and actor_id = 'aaaaaaaa-0000-4000-8000-00000000a001'),
  4,
  'every accepted edit is audited, by the admin who made it'
);

-- ---------------------------------------------------------------------------
-- Pull: the shop's own row in the contract's shape.

select is(
  tests.pulled_settings() - array['createdAt', 'updatedAt'],
  jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-000000000000',
    'tenantId', 'aaaaaaaa-0000-4000-8000-000000000000',
    'displayName', 'Автозапчастини на Лесі',
    'legalName', null,
    'address', null,
    'phone', '+380 44 000 00 00',
    'email', 'shop@example.com',
    'taxId', '12345678',
    'iban', 'UA213223130000026007233566001',
    'defaultMinStock', null,
    'shiftsEnabled', false,
    'deletedAt', null,
    'version', 5
  ),
  'pull sends the settings with camelCase fields'
);

-- ---------------------------------------------------------------------------
-- Roles: the super admin may edit, staff may not but can read.

set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000a003';
select is(tests.outcome(tests.edit('{"defaultMinStock": 3}')), 'accepted', 'a super admin can edit the settings');

set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000a002';
select is(tests.outcome(tests.edit('{"displayName": "Чужа назва"}')), 'forbidden', 'staff cannot edit the settings');
select is((tests.pulled_settings() ->> 'defaultMinStock')::numeric, 3::numeric, 'staff receive the settings');
select is(
  (select count(*)::integer from public.shop_settings),
  1,
  'staff read only their own shop''s settings'
);

-- ---------------------------------------------------------------------------
-- Isolation: shop B can neither read nor edit shop A's settings.

set local request.jwt.claim.sub = 'bbbbbbbb-0000-4000-8000-00000000b001';

select is(
  (select array_agg(id) from public.shop_settings),
  array['bbbbbbbb-0000-4000-8000-000000000000'::uuid],
  'an admin of another shop sees only their own settings'
);
select is(tests.pulled_settings() ->> 'id', 'bbbbbbbb-0000-4000-8000-000000000000', 'pull sends another shop only its own row');
select is(tests.outcome(tests.edit('{"displayName": "Захоплено"}')),
  'notFound', 'an admin cannot edit another shop''s settings');

-- ---------------------------------------------------------------------------
-- Clients only read: no direct writes.

select throws_ok(
  $$ update public.shop_settings set display_name = 'Напряму' $$,
  '42501',
  null,
  'clients cannot update the settings directly'
);

reset role;
select is(
  (select display_name from public.shop_settings where id = 'aaaaaaaa-0000-4000-8000-000000000000'),
  'Автозапчастини на Лесі',
  'shop A''s name is unchanged by the other shop'
);

select * from finish();
rollback;
