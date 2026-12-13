-- Returns: a `return` movement adds goods back to stock, recordable by any
-- role; with shifts on, a refund records the money given back, its lines
-- being `return` movements. A refund after the close is still accepted; each
-- shop sees only its own.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

-- ---------------------------------------------------------------------------
-- Fixtures: shop A with a staff member, a product, a register and an open
-- shift; shop B with an admin.

create schema tests;
grant usage on schema tests to authenticated;

create function tests.outcome(p_operation jsonb) returns text language sql as $$
  select coalesce(r ->> 'reason', r ->> 'status')
  from (select public.push(jsonb_build_array(p_operation)) -> 'results' -> 0 as r) result
$$;

create function tests.op(p_type text, p_payload jsonb) returns jsonb language sql as $$
  select jsonb_build_object(
    'id', gen_random_uuid(),
    'type', p_type,
    'payload', p_payload,
    'clientTimestamp', '2026-12-13T10:00:00Z',
    'deviceId', 'dddddddd-0000-4000-8000-000000000001'
  )
$$;

-- A refund of one line into a shift; the payments as given.
create function tests.refund(p_id uuid, p_shift uuid, p_line_id uuid, p_product uuid, p_quantity numeric, p_payments jsonb)
returns jsonb language sql as $$
  select tests.op('refund.create', jsonb_build_object(
    'id', p_id, 'shiftId', p_shift, 'payments', p_payments, 'currency', 'UAH',
    'occurredAt', '2026-12-13T12:00:00Z',
    'lines', jsonb_build_array(jsonb_build_object(
      'id', p_line_id, 'productId', p_product, 'quantityDelta', p_quantity, 'unitPriceMinor', 29000, 'unitCostMinor', 18000))
  ))
$$;

insert into public.tenants (id, name) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'Shop A'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'Shop B');
insert into public.profiles (id, display_name) values
  ('aaaaaaaa-0000-4000-8000-00000000a002', 'A staff'),
  ('bbbbbbbb-0000-4000-8000-00000000b001', 'B admin');
insert into public.memberships (tenant_id, user_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a002', 'staff'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'bbbbbbbb-0000-4000-8000-00000000b001', 'admin');
insert into public.products (id, tenant_id, name, unit) values
  ('aaaaaaaa-0000-4000-8000-0000000000f1', 'aaaaaaaa-0000-4000-8000-000000000000', 'Фільтр', 'pcs');
insert into public.cash_registers (id, tenant_id, name) values
  ('aaaaaaaa-0000-4000-8000-0000000000e1', 'aaaaaaaa-0000-4000-8000-000000000000', 'Каса 1');
insert into public.shifts (id, tenant_id, register_id, day, opened_at, opened_by, opening_cash_minor) values
  ('aaaaaaaa-0000-4000-8000-0000000000a5', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000000e1',
   '2026-12-13', '2026-12-13T06:00:00Z', 'aaaaaaaa-0000-4000-8000-00000000a002', 50000);

set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000a002';

-- ---------------------------------------------------------------------------
-- A plain return (shifts off): staff may, and it brings stock back.

select is(tests.outcome(tests.op('stock.move', jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-0000000000d1', 'productId', 'aaaaaaaa-0000-4000-8000-0000000000f1', 'type', 'return',
    'quantityDelta', 1, 'unitCostMinor', 18000, 'unitPriceMinor', 29000, 'currency', 'UAH', 'note', null,
    'occurredAt', '2026-12-13T09:00:00Z'))),
  'accepted', 'staff record a return');
select is(tests.outcome(tests.op('stock.move', jsonb_build_object(
    'id', gen_random_uuid(), 'productId', 'aaaaaaaa-0000-4000-8000-0000000000f1', 'type', 'return',
    'quantityDelta', -1, 'unitCostMinor', null, 'unitPriceMinor', null, 'currency', 'UAH', 'note', null,
    'occurredAt', '2026-12-13T09:00:00Z'))),
  'invalidPayload', 'a return cannot take stock out');

-- ---------------------------------------------------------------------------
-- A refund: the money given back, its lines returns.

select is(tests.outcome(tests.refund('aaaaaaaa-0000-4000-8000-0000000000c1', 'aaaaaaaa-0000-4000-8000-0000000000a5',
    'aaaaaaaa-0000-4000-8000-0000000000d2', 'aaaaaaaa-0000-4000-8000-0000000000f1', 2,
    '{"cashMinor": 50000, "cardMinor": 0, "transferMinor": 0}')),
  'accepted', 'staff give a refund');
select is(
  (select row(shift_id, cash_minor, card_minor, transfer_minor, created_by)::text from public.refunds where id = 'aaaaaaaa-0000-4000-8000-0000000000c1'),
  row('aaaaaaaa-0000-4000-8000-0000000000a5'::uuid, 50000::bigint, 0::bigint, 0::bigint, 'aaaaaaaa-0000-4000-8000-00000000a002'::uuid)::text,
  'the refund keeps its shift, the money given back and the seller'
);
select is(
  (select row(type, quantity_delta, unit_price_minor, source_type, source_id)::text from public.stock_movements where id = 'aaaaaaaa-0000-4000-8000-0000000000d2'),
  row('return', 2.000, 29000::bigint, 'refund', 'aaaaaaaa-0000-4000-8000-0000000000c1'::uuid)::text,
  'its line is a return pointing at the refund'
);
select is((select quantity from public.stock_levels where product_id = 'aaaaaaaa-0000-4000-8000-0000000000f1'),
  3.000, 'both returns brought the goods back to stock');

-- After the close: still accepted.
select is(tests.outcome(tests.op('shift.close', jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-0000000000a5', 'closingCashMinor', 0, 'closedAt', '2026-12-13T11:00:00Z'))),
  'accepted', 'the shift closes');
select is(tests.outcome(tests.refund('aaaaaaaa-0000-4000-8000-0000000000c2', 'aaaaaaaa-0000-4000-8000-0000000000a5',
    'aaaaaaaa-0000-4000-8000-0000000000d3', 'aaaaaaaa-0000-4000-8000-0000000000f1', 1,
    '{"cashMinor": 0, "cardMinor": 29000, "transferMinor": 0}')),
  'accepted', 'a refund after the close still happened, so it is accepted');

-- ---------------------------------------------------------------------------
-- Bad refunds: refused, nothing left behind.

select is(tests.outcome(tests.refund(gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-0000000000a9',
    gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-0000000000f1', 1, '{"cashMinor": 0, "cardMinor": 0, "transferMinor": 0}')),
  'notFound', 'a refund needs a shift that was opened');
select is(tests.outcome(tests.refund(gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-0000000000a5',
    gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-0000000000f1', 0, '{"cashMinor": 0, "cardMinor": 0, "transferMinor": 0}')),
  'invalidPayload', 'a refund line must bring something back');
select is(tests.outcome(tests.refund(gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-0000000000a5',
    gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-0000000000f1', 1, '{"cashMinor": -1, "cardMinor": 0, "transferMinor": 0}')),
  'invalidPayload', 'a negative amount is refused');
select is(tests.outcome(tests.refund(gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-0000000000a5',
    gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-0000000000f1', 1, '{"cashMinor": 100}')),
  'invalidPayload', 'a payment method left out is refused');
select is(tests.outcome(tests.refund('aaaaaaaa-0000-4000-8000-0000000000c3', 'aaaaaaaa-0000-4000-8000-0000000000a5',
    'aaaaaaaa-0000-4000-8000-0000000000d4', 'aaaaaaaa-0000-4000-8000-0000000000f9', 1, '{"cashMinor": 0, "cardMinor": 0, "transferMinor": 0}')),
  'notFound', 'a refund of a product the shop does not have is refused');
select is(
  (select count(*)::integer from public.refunds where id = 'aaaaaaaa-0000-4000-8000-0000000000c3')
  + (select count(*)::integer from public.stock_movements where id = 'aaaaaaaa-0000-4000-8000-0000000000d4'),
  0,
  'a refused refund leaves neither the refund nor its line'
);
select is(
  (select r - array['createdAt', 'updatedAt', 'tenantId'] from jsonb_array_elements(public.pull(null) -> 'changes' -> 'refunds') r
   where r ->> 'id' = 'aaaaaaaa-0000-4000-8000-0000000000c1'),
  jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-0000000000c1', 'shiftId', 'aaaaaaaa-0000-4000-8000-0000000000a5',
    'payments', jsonb_build_object('cashMinor', 50000, 'cardMinor', 0, 'transferMinor', 0),
    'currency', 'UAH', 'occurredAt', '2026-12-13T12:00:00.000000Z', 'createdBy', 'aaaaaaaa-0000-4000-8000-00000000a002',
    'deletedAt', null, 'version', 1
  ),
  'pull sends a refund in the contract''s shape'
);

-- ---------------------------------------------------------------------------
-- Isolation and no direct writes.

set local request.jwt.claim.sub = 'bbbbbbbb-0000-4000-8000-00000000b001';

select is((select count(*)::integer from public.refunds), 0, 'another shop reads none of the refunds');
select is(tests.outcome(tests.refund(gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-0000000000a5',
    gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-0000000000f1', 1, '{"cashMinor": 0, "cardMinor": 0, "transferMinor": 0}')),
  'notFound', 'another shop cannot refund into the shift');
select throws_ok(
  $$ insert into public.refunds (id, tenant_id, shift_id, occurred_at, created_by, server_seq)
     values (gen_random_uuid(), 'bbbbbbbb-0000-4000-8000-000000000000', gen_random_uuid(), now(), gen_random_uuid(), 1) $$,
  '42501',
  null,
  'clients cannot write refunds directly'
);

select * from finish();
rollback;
