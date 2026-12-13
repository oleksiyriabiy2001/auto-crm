-- Cash registers and shifts, part A: public.push applies register, shift and
-- receipt operations; two devices opening one shift offline end up in one
-- shift; a receipt writes all its lines or nothing; a sale into a closed
-- shift is still accepted; each shop sees only its own.
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

-- ---------------------------------------------------------------------------
-- Fixtures: shop A with an admin and a staff member and two products; shop B
-- with an admin. Ids used below:
-- R1 = A's register, RB = B's register, S1 = R1's shift on 2026-12-12.

create schema tests;
grant usage on schema tests to authenticated;

create function tests.outcome(p_operation jsonb) returns text language sql as $$
  select coalesce(r ->> 'reason', r ->> 'status')
  from (select public.push(jsonb_build_array(p_operation)) -> 'results' -> 0 as r) result
$$;

create function tests.op(p_type text, p_payload jsonb, p_base_version integer default null) returns jsonb language sql as $$
  select jsonb_build_object(
    'id', gen_random_uuid(),
    'type', p_type,
    'payload', p_payload,
    'clientTimestamp', '2026-12-12T10:00:00Z',
    'deviceId', 'dddddddd-0000-4000-8000-000000000001'
  ) || case when p_base_version is null then '{}'::jsonb else jsonb_build_object('baseVersion', p_base_version) end
$$;

-- shiftId from packages/core/src/shifts.ts, computed here before switching to
-- the client role.
create table tests.ids (name text primary key, id uuid not null);
insert into tests.ids values
  ('S1', extensions.uuid_generate_v5('649c8ab6-3376-40fb-a171-afcb6050b96a', 'aaaaaaaa-0000-4000-8000-0000000000e1/2026-12-12')),
  ('S1 next day', extensions.uuid_generate_v5('649c8ab6-3376-40fb-a171-afcb6050b96a', 'aaaaaaaa-0000-4000-8000-0000000000e1/2026-12-13')),
  ('RB shift', extensions.uuid_generate_v5('649c8ab6-3376-40fb-a171-afcb6050b96a', 'bbbbbbbb-0000-4000-8000-0000000000e1/2026-12-12'));
grant select on tests.ids to authenticated;

create function tests.id(p_name text) returns uuid language sql as $$
  select id from tests.ids where name = p_name
$$;

create function tests.open_shift(p_name text, p_register uuid, p_day text, p_cash bigint) returns jsonb language sql as $$
  select tests.op('shift.open', jsonb_build_object(
    'id', tests.id(p_name), 'registerId', p_register, 'day', p_day,
    'openingCashMinor', p_cash, 'currency', 'UAH', 'openedAt', p_day || 'T06:00:00Z'
  ))
$$;

create function tests.line(p_id uuid, p_product uuid, p_quantity numeric, p_price bigint default 29000) returns jsonb language sql as $$
  select jsonb_build_object('id', p_id, 'productId', p_product, 'quantityDelta', p_quantity, 'unitPriceMinor', p_price, 'unitCostMinor', 18000)
$$;

create function tests.receipt(p_id uuid, p_shift uuid, p_lines jsonb, p_method text default 'cash', p_at text default '2026-12-12T10:00:00Z')
returns jsonb language sql as $$
  select tests.op('receipt.create', jsonb_build_object(
    'id', p_id, 'shiftId', p_shift, 'paymentMethod', p_method, 'currency', 'UAH',
    'occurredAt', p_at, 'lines', p_lines
  ))
$$;

-- A receipt paid with an amount per method (split payments).
create function tests.paid(p_id uuid, p_shift uuid, p_lines jsonb, p_payments jsonb) returns jsonb language sql as $$
  select jsonb_set(tests.receipt(p_id, p_shift, p_lines) #- '{payload,paymentMethod}', '{payload,payments}', p_payments)
$$;

-- A receipt with a discount, for part B.
create function tests.discounted(p_id uuid, p_shift uuid, p_lines jsonb, p_discount bigint) returns jsonb language sql as $$
  select jsonb_set(tests.receipt(p_id, p_shift, p_lines), '{payload,discountMinor}', to_jsonb(p_discount))
$$;

insert into public.tenants (id, name) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'Shop A'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'Shop B');
insert into public.shop_settings (id, tenant_id, display_name) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000000', 'Shop A');
insert into public.profiles (id, display_name) values
  ('aaaaaaaa-0000-4000-8000-00000000a001', 'A admin'),
  ('aaaaaaaa-0000-4000-8000-00000000a002', 'A staff'),
  ('bbbbbbbb-0000-4000-8000-00000000b001', 'B admin');
insert into public.memberships (tenant_id, user_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a002', 'staff'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'bbbbbbbb-0000-4000-8000-00000000b001', 'admin');
insert into public.products (id, tenant_id, name, unit) values
  ('aaaaaaaa-0000-4000-8000-0000000000f1', 'aaaaaaaa-0000-4000-8000-000000000000', 'Фільтр', 'pcs'),
  ('aaaaaaaa-0000-4000-8000-0000000000f2', 'aaaaaaaa-0000-4000-8000-000000000000', 'Олива', 'l');

set local role authenticated;

-- ---------------------------------------------------------------------------
-- Registers: admins only.

set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000a001';

select is(tests.outcome(tests.op('register.create', '{"id": "aaaaaaaa-0000-4000-8000-0000000000e1", "name": "Каса 1"}')),
  'accepted', 'an admin adds a register');
select is(tests.outcome(tests.op('register.create', '{"id": "aaaaaaaa-0000-4000-8000-0000000000e2", "name": " "}')),
  'invalidPayload', 'a register needs a name');
select is(tests.outcome(tests.op('register.update', '{"id": "aaaaaaaa-0000-4000-8000-0000000000e1", "changes": {"name": "Головна"}}')),
  'invalidPayload', 'renaming a register needs a base version');
select is(tests.outcome(tests.op('register.update', '{"id": "aaaaaaaa-0000-4000-8000-0000000000e1", "changes": {"name": "Головна"}}', 1)),
  'accepted', 'an admin renames a register');
select is((select name from public.cash_registers where id = 'aaaaaaaa-0000-4000-8000-0000000000e1'),
  'Головна', 'the new name is stored');

set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000a002';

select is(tests.outcome(tests.op('register.create', '{"id": "aaaaaaaa-0000-4000-8000-0000000000e3", "name": "Моя"}')),
  'forbidden', 'staff cannot add a register');

-- ---------------------------------------------------------------------------
-- Opening: staff may; a second opening of the same shift joins the first.

select is(tests.outcome(tests.open_shift('S1', 'aaaaaaaa-0000-4000-8000-0000000000e1', '2026-12-12', 50000)),
  'accepted', 'staff open the register''s shift');
select is(
  (select row(register_id, day, opened_by, opening_cash_minor, closed_at)::text from public.shifts where id = tests.id('S1')),
  row('aaaaaaaa-0000-4000-8000-0000000000e1'::uuid, '2026-12-12'::date, 'aaaaaaaa-0000-4000-8000-00000000a002'::uuid, 50000::bigint, null::timestamptz)::text,
  'the shift is stored with who opened it and the opening cash'
);

set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000a001';

select is(tests.outcome(tests.open_shift('S1', 'aaaaaaaa-0000-4000-8000-0000000000e1', '2026-12-12', 30000)),
  'accepted', 'a second device opening the same shift offline is accepted');
select is(
  (select array_agg(row(opened_by, opening_cash_minor, version)::text) from public.shifts where register_id = 'aaaaaaaa-0000-4000-8000-0000000000e1'),
  array[row('aaaaaaaa-0000-4000-8000-00000000a002'::uuid, 50000::bigint, 1)::text],
  'it joins the one shift: the first opening and its cash stay'
);
select is(tests.outcome(tests.op('shift.open', jsonb_build_object(
    'id', gen_random_uuid(), 'registerId', 'aaaaaaaa-0000-4000-8000-0000000000e1', 'day', '2026-12-14',
    'openingCashMinor', 0, 'currency', 'UAH', 'openedAt', '2026-12-14T06:00:00Z'))),
  'invalidPayload', 'a shift id that does not come from its register and day is refused');
select is(tests.outcome(tests.open_shift('S1 next day', 'aaaaaaaa-0000-4000-8000-0000000000e9', '2026-12-13', 0)),
  'notFound', 'a shift needs a register of the shop');
select is(tests.outcome(tests.open_shift('S1', 'aaaaaaaa-0000-4000-8000-0000000000e1', '2026-12-12', -1)),
  'invalidPayload', 'the opening cash cannot be negative');

-- ---------------------------------------------------------------------------
-- Receipts: the receipt and its lines together, or nothing.

set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000a002';

select is(tests.outcome(tests.receipt('aaaaaaaa-0000-4000-8000-0000000000c1', tests.id('S1'), jsonb_build_array(
    tests.line('aaaaaaaa-0000-4000-8000-0000000000d1', 'aaaaaaaa-0000-4000-8000-0000000000f1', -2),
    tests.line('aaaaaaaa-0000-4000-8000-0000000000d2', 'aaaaaaaa-0000-4000-8000-0000000000f2', -1.5, 36000)))),
  'accepted', 'staff record a receipt with two lines');
select is(
  (select row(shift_id, cash_minor, card_minor, transfer_minor, created_by)::text from public.receipts where id = 'aaaaaaaa-0000-4000-8000-0000000000c1'),
  row(tests.id('S1'), 112000::bigint, 0::bigint, 0::bigint, 'aaaaaaaa-0000-4000-8000-00000000a002'::uuid)::text,
  'the receipt keeps its shift, payment and seller; one sent with a single method pays all of it that way'
);
select is(
  (select array_agg(row(type, quantity_delta, unit_price_minor, source_type, created_by)::text order by quantity_delta)
   from public.stock_movements where source_id = 'aaaaaaaa-0000-4000-8000-0000000000c1'),
  array[
    row('sale', -2.000, 29000::bigint, 'receipt', 'aaaaaaaa-0000-4000-8000-00000000a002'::uuid)::text,
    row('sale', -1.500, 36000::bigint, 'receipt', 'aaaaaaaa-0000-4000-8000-00000000a002'::uuid)::text
  ],
  'its lines are sale movements pointing at the receipt'
);
select is((select quantity from public.stock_levels where product_id = 'aaaaaaaa-0000-4000-8000-0000000000f1'),
  -2.000, 'the lines take stock out, flagged negative rather than refused');

select is(tests.outcome(tests.receipt('aaaaaaaa-0000-4000-8000-0000000000c2', tests.id('S1'), jsonb_build_array(
    tests.line('aaaaaaaa-0000-4000-8000-0000000000d3', 'aaaaaaaa-0000-4000-8000-0000000000f1', -1),
    tests.line('aaaaaaaa-0000-4000-8000-0000000000d4', 'aaaaaaaa-0000-4000-8000-0000000000f2', 1)))),
  'invalidPayload', 'a line that adds stock is refused');
select is(tests.outcome(tests.receipt('aaaaaaaa-0000-4000-8000-0000000000c3', tests.id('S1'), jsonb_build_array(
    tests.line('aaaaaaaa-0000-4000-8000-0000000000d5', 'aaaaaaaa-0000-4000-8000-0000000000f1', -1),
    tests.line('aaaaaaaa-0000-4000-8000-0000000000d6', 'aaaaaaaa-0000-4000-8000-0000000000f9', -1)))),
  'notFound', 'a line for a product the shop does not have is refused');
select is(tests.outcome(tests.receipt('aaaaaaaa-0000-4000-8000-0000000000c4', tests.id('S1'), jsonb_build_array(
    tests.line('aaaaaaaa-0000-4000-8000-0000000000d7', 'aaaaaaaa-0000-4000-8000-0000000000f1', -1),
    tests.line('aaaaaaaa-0000-4000-8000-0000000000d1', 'aaaaaaaa-0000-4000-8000-0000000000f1', -1)))),
  'invalidPayload', 'a line reusing a stored movement id is refused');
select is(
  (select count(*)::integer from public.receipts where id in (
    'aaaaaaaa-0000-4000-8000-0000000000c2', 'aaaaaaaa-0000-4000-8000-0000000000c3', 'aaaaaaaa-0000-4000-8000-0000000000c4'))
  + (select count(*)::integer from public.stock_movements where id in (
    'aaaaaaaa-0000-4000-8000-0000000000d3', 'aaaaaaaa-0000-4000-8000-0000000000d5', 'aaaaaaaa-0000-4000-8000-0000000000d7')),
  0,
  'a refused receipt leaves neither the receipt nor any line behind'
);
select is(tests.outcome(tests.receipt('aaaaaaaa-0000-4000-8000-0000000000c5', tests.id('S1'), '[]'::jsonb)),
  'invalidPayload', 'a receipt needs a line');
select is(tests.outcome(tests.receipt('aaaaaaaa-0000-4000-8000-0000000000c6', tests.id('S1'),
    jsonb_build_array(tests.line('aaaaaaaa-0000-4000-8000-0000000000d8', 'aaaaaaaa-0000-4000-8000-0000000000f1', -1)), 'credit')),
  'invalidPayload', 'an unknown payment method is refused');
select is(tests.outcome(tests.receipt('aaaaaaaa-0000-4000-8000-0000000000c7', tests.id('S1 next day'),
    jsonb_build_array(tests.line('aaaaaaaa-0000-4000-8000-0000000000d9', 'aaaaaaaa-0000-4000-8000-0000000000f1', -1)))),
  'notFound', 'a receipt needs a shift that was opened');

-- ---------------------------------------------------------------------------
-- Split payments: an amount per method, adding up to what is due. Each
-- receipt below sells one unit at 290,00.

select is(tests.outcome(tests.paid('aaaaaaaa-0000-4000-8000-0000000000cd', tests.id('S1'),
    jsonb_build_array(tests.line('aaaaaaaa-0000-4000-8000-0000000000e5', 'aaaaaaaa-0000-4000-8000-0000000000f1', -1)),
    '{"cashMinor": 10000, "cardMinor": 19000, "transferMinor": 0}')),
  'accepted', 'a receipt paid part in cash, part by card is accepted');
select is(
  (select row(cash_minor, card_minor, transfer_minor)::text from public.receipts where id = 'aaaaaaaa-0000-4000-8000-0000000000cd'),
  row(10000::bigint, 19000::bigint, 0::bigint)::text,
  'its parts are stored'
);
select is(tests.outcome(tests.paid('aaaaaaaa-0000-4000-8000-0000000000ce', tests.id('S1'),
    jsonb_build_array(tests.line('aaaaaaaa-0000-4000-8000-0000000000e6', 'aaaaaaaa-0000-4000-8000-0000000000f1', -1)),
    '{"cashMinor": 10000, "cardMinor": 10000, "transferMinor": 0}')),
  'invalidPayload', 'parts that do not add up to what is due are refused');
select is(tests.outcome(tests.paid('aaaaaaaa-0000-4000-8000-0000000000ce', tests.id('S1'),
    jsonb_build_array(tests.line('aaaaaaaa-0000-4000-8000-0000000000e6', 'aaaaaaaa-0000-4000-8000-0000000000f1', -1)),
    '{"cashMinor": 30000, "cardMinor": -1000, "transferMinor": 0}')),
  'invalidPayload', 'a negative part is refused, even when the sum is right');
select is(tests.outcome(tests.paid('aaaaaaaa-0000-4000-8000-0000000000ce', tests.id('S1'),
    jsonb_build_array(tests.line('aaaaaaaa-0000-4000-8000-0000000000e6', 'aaaaaaaa-0000-4000-8000-0000000000f1', -1)),
    '{"cashMinor": 29000}')),
  'invalidPayload', 'a part left out is refused');
select is(
  (select r -> 'payments' from jsonb_array_elements(public.pull(null) -> 'changes' -> 'receipts') r
   where r ->> 'id' = 'aaaaaaaa-0000-4000-8000-0000000000cd'),
  '{"cashMinor": 10000, "cardMinor": 19000, "transferMinor": 0}'::jsonb,
  'pull sends a receipt''s payments'
);

-- ---------------------------------------------------------------------------
-- Discounts: off the whole receipt, at most what its priced lines come to.
-- Each receipt below has a line at 290,00 and a line without a price.

select is(tests.outcome(tests.discounted('aaaaaaaa-0000-4000-8000-0000000000cb', tests.id('S1'), jsonb_build_array(
    tests.line('aaaaaaaa-0000-4000-8000-0000000000db', 'aaaaaaaa-0000-4000-8000-0000000000f1', -1),
    tests.line('aaaaaaaa-0000-4000-8000-0000000000dc', 'aaaaaaaa-0000-4000-8000-0000000000f2', -1, null)), 29000)),
  'accepted', 'a discount of all the priced lines is accepted');
select is(tests.outcome(tests.discounted('aaaaaaaa-0000-4000-8000-0000000000cc', tests.id('S1'), jsonb_build_array(
    tests.line('aaaaaaaa-0000-4000-8000-0000000000dd', 'aaaaaaaa-0000-4000-8000-0000000000f1', -1),
    tests.line('aaaaaaaa-0000-4000-8000-0000000000de', 'aaaaaaaa-0000-4000-8000-0000000000f2', -1, null)), 29001)),
  'invalidPayload', 'a discount above the priced lines is refused');
select is(
  (select array_agg(row(id, discount_minor)::text order by id) from public.receipts
   where id in ('aaaaaaaa-0000-4000-8000-0000000000c1', 'aaaaaaaa-0000-4000-8000-0000000000cb', 'aaaaaaaa-0000-4000-8000-0000000000cc')),
  array[
    row('aaaaaaaa-0000-4000-8000-0000000000c1'::uuid, 0::bigint)::text,
    row('aaaaaaaa-0000-4000-8000-0000000000cb'::uuid, 29000::bigint)::text
  ],
  'the discount is stored, a receipt sent without one has none, and a refused one leaves nothing'
);
select is(
  (select r -> 'discountMinor' from jsonb_array_elements(public.pull(null) -> 'changes' -> 'receipts') r
   where r ->> 'id' = 'aaaaaaaa-0000-4000-8000-0000000000cb'),
  '29000'::jsonb,
  'pull sends a receipt''s discount'
);

-- ---------------------------------------------------------------------------
-- Closing: once; a sale after it is still accepted.

select is(tests.outcome(tests.op('shift.close', jsonb_build_object(
    'id', tests.id('S1'), 'closingCashMinor', 70000, 'closedAt', '2026-12-12T18:00:00Z'))),
  'accepted', 'staff close the shift with the counted cash');

set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000a001';

select is(tests.outcome(tests.op('shift.close', jsonb_build_object(
    'id', tests.id('S1'), 'closingCashMinor', 1, 'closedAt', '2026-12-12T19:00:00Z'))),
  'accepted', 'closing a closed shift is accepted');
select is(
  (select row(closed_at, closed_by, closing_cash_minor)::text from public.shifts where id = tests.id('S1')),
  row('2026-12-12T18:00:00Z'::timestamptz, 'aaaaaaaa-0000-4000-8000-00000000a002'::uuid, 70000::bigint)::text,
  'and changes nothing: the first close stays'
);
select is(tests.outcome(tests.receipt('aaaaaaaa-0000-4000-8000-0000000000ca', tests.id('S1'),
    jsonb_build_array(tests.line('aaaaaaaa-0000-4000-8000-0000000000da', 'aaaaaaaa-0000-4000-8000-0000000000f1', -1)),
    'card', '2026-12-12T18:30:00Z')),
  'accepted', 'a sale after the close still happened, so it is accepted');
select is(tests.outcome(tests.op('shift.close', jsonb_build_object(
    'id', tests.id('S1 next day'), 'closingCashMinor', 0, 'closedAt', '2026-12-13T18:00:00Z'))),
  'notFound', 'a shift that was never opened cannot be closed');

-- ---------------------------------------------------------------------------
-- Deleting a register keeps its shifts and receipts, and opens no new shift.

select is(tests.outcome(tests.op('register.delete', '{"id": "aaaaaaaa-0000-4000-8000-0000000000e1"}', 2)),
  'accepted', 'an admin deletes a register');
select is((select count(*)::integer from public.receipts where shift_id = tests.id('S1')),
  4, 'its shifts and receipts stay');
select is(tests.outcome(tests.open_shift('S1 next day', 'aaaaaaaa-0000-4000-8000-0000000000e1', '2026-12-13', 0)),
  'notFound', 'a deleted register opens no shift');

-- ---------------------------------------------------------------------------
-- The settings switch, and what pull sends.

select is(tests.outcome(tests.op('settings.update', '{"id": "aaaaaaaa-0000-4000-8000-000000000000", "changes": {"shiftsEnabled": true}}', 1)),
  'accepted', 'an admin turns shifts on');
select is(
  (select jsonb_build_object(
    'settings', changes -> 'shopSettings' -> 0 -> 'shiftsEnabled',
    'registers', jsonb_array_length(changes -> 'cashRegisters'),
    'shift', (changes -> 'shifts' -> 0) - array['createdAt', 'updatedAt', 'tenantId'],
    'receipts', jsonb_array_length(changes -> 'receipts')
  ) from (select public.pull(null) -> 'changes' as changes) pulled),
  jsonb_build_object(
    'settings', true,
    'registers', 1,
    'shift', jsonb_build_object(
      'id', tests.id('S1'), 'registerId', 'aaaaaaaa-0000-4000-8000-0000000000e1', 'day', '2026-12-12',
      'openedAt', '2026-12-12T06:00:00.000000Z', 'openedBy', 'aaaaaaaa-0000-4000-8000-00000000a002',
      'openingCashMinor', 50000, 'currency', 'UAH',
      'closedAt', '2026-12-12T18:00:00.000000Z', 'closedBy', 'aaaaaaaa-0000-4000-8000-00000000a002',
      'closingCashMinor', 70000, 'deletedAt', null, 'version', 2
    ),
    'receipts', 4
  ),
  'pull sends the switch, registers, shifts and receipts in the contract''s shape'
);

-- ---------------------------------------------------------------------------
-- Isolation: shop B sees none of it and cannot use A's shift.

set local request.jwt.claim.sub = 'bbbbbbbb-0000-4000-8000-00000000b001';

select is(
  (select count(*)::integer from public.cash_registers) + (select count(*)::integer from public.shifts) + (select count(*)::integer from public.receipts),
  0,
  'an admin of another shop reads none of its registers, shifts or receipts'
);
select is(tests.outcome(tests.receipt('bbbbbbbb-0000-4000-8000-0000000000c1', tests.id('S1'),
    jsonb_build_array(tests.line('bbbbbbbb-0000-4000-8000-0000000000d1', 'aaaaaaaa-0000-4000-8000-0000000000f1', -1)))),
  'notFound', 'another shop cannot sell into the shift');
select throws_ok(
  $$ insert into public.cash_registers (id, tenant_id, name, server_seq)
     values (gen_random_uuid(), 'bbbbbbbb-0000-4000-8000-000000000000', 'Напряму', 1) $$,
  '42501',
  null,
  'clients cannot write the tables directly'
);

select * from finish();
rollback;
