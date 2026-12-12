-- Provisioning functions (SPEC "Tenancy, roles and provisioning"): only the
-- secret key may call them, and each is all or nothing.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

-- ---------------------------------------------------------------------------
-- Only service_role may execute them.

select ok(
  not has_function_privilege('anon', 'public.provision_shop(uuid, text, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.provision_shop(uuid, text, text)', 'execute'),
  'clients cannot provision a shop'
);
select ok(
  not has_function_privilege('anon', 'public.add_shop_member(uuid, uuid, text, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.add_shop_member(uuid, uuid, text, text)', 'execute'),
  'clients cannot add a member'
);
select ok(
  not has_function_privilege('anon', 'public.set_shop_status(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.set_shop_status(uuid, text)', 'execute'),
  'clients cannot suspend a shop'
);
select ok(
  has_function_privilege('service_role', 'public.provision_shop(uuid, text, text)', 'execute')
  and has_function_privilege('service_role', 'public.add_shop_member(uuid, uuid, text, text)', 'execute')
  and has_function_privilege('service_role', 'public.set_shop_status(uuid, text)', 'execute'),
  'the secret key can call all three'
);

-- The secret key gets exactly the table rights provisioning needs, granted in
-- a migration: hosted projects do not grant service_role new tables by default.
select ok(
  has_table_privilege('service_role', 'public.tenants', 'insert')
  and has_table_privilege('service_role', 'public.profiles', 'insert')
  and has_table_privilege('service_role', 'public.memberships', 'insert')
  and has_column_privilege('service_role', 'public.tenants', 'status', 'update'),
  'the secret key may create shops and people and change a shop''s status'
);
select ok(
  not has_table_privilege('service_role', 'public.tenants', 'delete')
  and not has_table_privilege('service_role', 'public.profiles', 'delete')
  and not has_table_privilege('service_role', 'public.memberships', 'delete'),
  'the secret key cannot delete shops or people'
);
select ok(
  has_table_privilege('service_role', 'public.shop_settings', 'insert')
  and not has_table_privilege('service_role', 'public.shop_settings', 'update')
  and not has_table_privilege('service_role', 'public.shop_settings', 'delete'),
  'the secret key may create a shop''s settings but not change or delete them'
);
select ok(
  not has_column_privilege('service_role', 'public.tenants', 'name', 'update')
  and not has_table_privilege('service_role', 'public.memberships', 'update'),
  'the secret key cannot rename a shop or change a membership'
);

set local role service_role;

-- ---------------------------------------------------------------------------
-- provision_shop: tenant, owner profile and super_admin membership together.

create temp table shop on commit drop as
select public.provision_shop('bbbbbbbb-0000-4000-8000-000000000001', '  Шиномонтаж Схід  ', ' Ігор ') as id;

select is(
  (select name from public.tenants where id = (select id from shop)),
  'Шиномонтаж Схід',
  'the shop is created with a trimmed name'
);
select is(
  (select status from public.tenants where id = (select id from shop)),
  'active',
  'a new shop is active'
);
select is(
  (select display_name from public.shop_settings where id = (select id from shop)),
  'Шиномонтаж Схід',
  'the shop''s settings are created with its name'
);
select is(
  (select tenant_id from public.shop_settings where id = (select id from shop)),
  (select id from shop),
  'the settings row belongs to the new shop'
);
select is(
  (select display_name from public.profiles where id = 'bbbbbbbb-0000-4000-8000-000000000001'),
  'Ігор',
  'the owner profile is created with a trimmed name'
);
select is(
  (select role from public.memberships where user_id = 'bbbbbbbb-0000-4000-8000-000000000001'),
  'super_admin',
  'the owner is the shop''s super admin'
);

-- A user who already has a profile cannot own a second shop, and the failed
-- call leaves no shop behind.
select throws_ok(
  $$ select public.provision_shop('bbbbbbbb-0000-4000-8000-000000000001', 'Друга', 'Ігор') $$,
  '23505'
);
select is(
  (select count(*)::integer from public.tenants where name = 'Друга'),
  0,
  'a failed provisioning leaves no shop'
);

-- ---------------------------------------------------------------------------
-- add_shop_member: admins and staff only; the shop must exist.

select public.add_shop_member((select id from shop), 'bbbbbbbb-0000-4000-8000-000000000002', 'Марія', 'staff');
select is(
  (select role from public.memberships where user_id = 'bbbbbbbb-0000-4000-8000-000000000002' and tenant_id = (select id from shop)),
  'staff',
  'a staff member is added to the shop'
);
select throws_ok(
  $$ select public.add_shop_member((select id from shop), 'bbbbbbbb-0000-4000-8000-000000000003', 'Інший', 'super_admin') $$,
  '22023',
  'role must be admin or staff',
  'a second super admin cannot be added'
);
select throws_ok(
  $$ select public.add_shop_member('cccccccc-0000-4000-8000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000004', 'Ніхто', 'staff') $$,
  '23503'
);
select is(
  (select count(*)::integer from public.profiles where id = 'bbbbbbbb-0000-4000-8000-000000000004'),
  0,
  'a failed add leaves no profile'
);

-- ---------------------------------------------------------------------------
-- set_shop_status: suspend and reactivate an existing shop.

select public.set_shop_status((select id from shop), 'suspended');
select is(
  (select status from public.tenants where id = (select id from shop)),
  'suspended',
  'a shop can be suspended'
);
select throws_ok(
  $$ select public.set_shop_status('cccccccc-0000-4000-8000-000000000000', 'active') $$,
  'P0002',
  'shop not found',
  'an unknown shop is reported'
);

select * from finish();
rollback;
