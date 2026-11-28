-- AUD-1: public.pull_audit_log sends the audit log to admins only, in the
-- contract's camelCase shape, paged by its own cursor. public.pull does not
-- carry it, so a staff member's sync on a shared device cannot move the cursor
-- past entries the admin has not received.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

create schema tests;
grant usage on schema tests to authenticated;

create function tests.op(p_type text, p_payload jsonb, p_base_version integer default null) returns jsonb language sql as $$
  select jsonb_build_object(
    'id', gen_random_uuid(),
    'type', p_type,
    'payload', p_payload,
    'clientTimestamp', '2026-11-28T10:00:00Z',
    'deviceId', 'dddddddd-0000-4000-8000-000000000001'
  ) || case when p_base_version is null then '{}'::jsonb else jsonb_build_object('baseVersion', p_base_version) end
$$;

create function tests.sign_in(p_user_id uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p_user_id::text, true)
$$;

-- Every audit entry after the cursor, across pages.
create function tests.audit(p_cursor text default null) returns jsonb language plpgsql as $$
declare
  v_response jsonb := public.pull_audit_log(p_cursor);
  v_entries jsonb := v_response -> 'entries';
begin
  while (v_response ->> 'hasMore')::boolean loop
    v_response := public.pull_audit_log(v_response ->> 'cursor');
    v_entries := v_entries || (v_response -> 'entries');
  end loop;
  return v_entries;
end;
$$;

-- The cursor after the last page.
create function tests.audit_cursor() returns text language plpgsql as $$
declare
  v_response jsonb := public.pull_audit_log(null);
begin
  while (v_response ->> 'hasMore')::boolean loop
    v_response := public.pull_audit_log(v_response ->> 'cursor');
  end loop;
  return v_response ->> 'cursor';
end;
$$;

insert into public.tenants (id, name) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'Shop A'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'Shop B');
insert into public.profiles (id, display_name) values
  ('aaaaaaaa-0000-4000-8000-00000000a001', 'A admin'),
  ('aaaaaaaa-0000-4000-8000-00000000a002', 'A staff'),
  ('bbbbbbbb-0000-4000-8000-00000000b001', 'B admin'),
  ('cccccccc-0000-4000-8000-00000000c001', 'No shop');
insert into public.memberships (tenant_id, user_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a002', 'staff'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'bbbbbbbb-0000-4000-8000-00000000b001', 'admin');

set local role authenticated;
select tests.sign_in('aaaaaaaa-0000-4000-8000-00000000a001');

-- Shop A's admin creates a product, edits its price and records an adjustment:
-- the edit and the adjustment are audited, the create is not.
select public.push(jsonb_build_array(tests.op('product.create', jsonb_build_object(
  'id', 'aaaaaaaa-0000-4000-8000-0000000000f1', 'sku', null, 'name', 'Олива 5W-30', 'description', null,
  'categoryId', null, 'unit', 'l', 'costPriceMinor', 32000, 'salePriceMinor', 41500, 'currency', 'UAH',
  'minStock', null, 'locationNote', null, 'isActive', true, 'barcodes', '[]'::jsonb))));
select public.push(jsonb_build_array(tests.op('product.update',
  '{"id": "aaaaaaaa-0000-4000-8000-0000000000f1", "changes": {"salePriceMinor": 45000}}', 1)));
select public.push(jsonb_build_array(tests.op('stock.move', jsonb_build_object(
  'id', 'aaaaaaaa-0000-4000-8000-0000000000c1', 'productId', 'aaaaaaaa-0000-4000-8000-0000000000f1',
  'type', 'adjustment', 'quantityDelta', -2, 'unitCostMinor', 32000, 'unitPriceMinor', 45000,
  'currency', 'UAH', 'note', 'Перерахунок', 'occurredAt', '2026-11-28T10:00:00Z'))));

-- Admin
select is(jsonb_array_length(tests.audit()), 2, 'an admin pulls the shop''s audit entries');
select is(
  (select e - 'id' - 'at' from jsonb_array_elements(tests.audit()) e where e ->> 'action' = 'update'),
  '{"tenantId": "aaaaaaaa-0000-4000-8000-000000000000", "actorId": "aaaaaaaa-0000-4000-8000-00000000a001",
    "actorName": "A admin", "entity": "product", "entityId": "aaaaaaaa-0000-4000-8000-0000000000f1", "action": "update",
    "changes": {"salePriceMinor": {"old": 41500, "new": 45000}}}'::jsonb,
  'a product edit arrives in the contract''s shape, with camelCase field names');
select matches(
  tests.audit() -> 0 ->> 'at',
  '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$',
  'the audit time is UTC ending in Z');
select is(
  (select e -> 'changes' from jsonb_array_elements(tests.audit()) e where e ->> 'action' = 'adjustment'),
  '{"productId": "aaaaaaaa-0000-4000-8000-0000000000f1", "quantityDelta": -2.000, "note": "Перерахунок"}'::jsonb,
  'an adjustment arrives with its product, quantity and note');
select is(
  public.pull(null) -> 'changes' ? 'auditLog',
  false,
  'pull itself does not carry the audit log');

-- A member whose membership row is gone has no readable name.
reset role;
insert into public.audit_log (tenant_id, actor_id, entity, entity_id, action, changes)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'cccccccc-0000-4000-8000-00000000c001', 'product',
  'aaaaaaaa-0000-4000-8000-0000000000f1', 'update', '{"name": {"old": "A", "new": "B"}}');
set local role authenticated;
select is(
  (select e -> 'actorName' from jsonb_array_elements(tests.audit()) e where e ->> 'actorId' = 'cccccccc-0000-4000-8000-00000000c001'),
  'null'::jsonb,
  'an entry by someone outside the shop has no actor name');
reset role;
delete from public.audit_log where actor_id = 'cccccccc-0000-4000-8000-00000000c001';
set local role authenticated;

-- Paging by the audit log's own cursor.
select set_config('tests.cursor', tests.audit_cursor(), true);
select is(
  public.pull_audit_log(current_setting('tests.cursor')),
  jsonb_build_object('entries', '[]'::jsonb, 'cursor', current_setting('tests.cursor'), 'hasMore', false),
  'a pull with nothing new returns no entries and the same cursor');

select public.push(jsonb_build_array(tests.op('product.delete', '{"id": "aaaaaaaa-0000-4000-8000-0000000000f1"}', 2)));
select is(jsonb_array_length(tests.audit(current_setting('tests.cursor'))), 1, 'a new audit entry arrives after the cursor, once');
select is(
  (select array_agg(key) from jsonb_object_keys(tests.audit(current_setting('tests.cursor')) -> 0 -> 'changes') key),
  array['deletedAt'],
  'a delete names the deletedAt field in camelCase');

-- Staff: same shop, no audit log, and no error that would stop their sync.
select tests.sign_in('aaaaaaaa-0000-4000-8000-00000000a002');
select is(public.pull_audit_log(null) -> 'entries', '[]'::jsonb, 'staff pull no audit entries');
select is(public.pull_audit_log(null) ->> 'hasMore', 'false', 'staff are told there is nothing more');
select is(
  (select count(*)::integer from public.audit_log),
  0,
  'staff cannot read the audit log directly either');

-- Other callers
select tests.sign_in('bbbbbbbb-0000-4000-8000-00000000b001');
select is(tests.audit(), '[]'::jsonb, 'an admin of another shop pulls none of shop A''s audit entries');

select tests.sign_in('cccccccc-0000-4000-8000-00000000c001');
select throws_ok($$select public.pull_audit_log(null)$$, '42501', null, 'a user with no shop cannot pull the audit log');

reset role;
set local role anon;
select throws_ok($$select public.pull_audit_log(null)$$, '42501', null, 'anon cannot pull the audit log');

select * from finish();
rollback;
