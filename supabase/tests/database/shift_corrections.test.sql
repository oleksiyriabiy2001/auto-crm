-- Shift corrections (SHF-6): admins correct a shift's opening and counted
-- cash, how a receipt was paid, or cancel a receipt, whose goods come back as
-- `cancel` movements; each correction is audited, an ordinary close is not.
-- Anyone records cash put in or taken out. Each shop sees only its own.
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

-- ---------------------------------------------------------------------------
-- Fixtures: shop A with a staff member, an admin, a product, a register, an
-- open shift and a receipt of two lines; shop B with an admin.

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

-- cancelMovementId in packages/core/src/shifts.ts.
create function tests.cancel_id(p_sale uuid) returns uuid language sql as $$
  select extensions.uuid_generate_v5('dde2c8f2-397d-4a1c-b695-723bc00e3cb8', p_sale::text)
$$;

create function tests.cancel_line(p_sale uuid, p_quantity numeric) returns jsonb language sql as $$
  select jsonb_build_object(
    'id', tests.cancel_id(p_sale), 'saleMovementId', p_sale, 'productId', 'aaaaaaaa-0000-4000-8000-0000000000f1',
    'quantityDelta', p_quantity, 'unitPriceMinor', 29000, 'unitCostMinor', 18000)
$$;

create function tests.cancel(p_lines jsonb) returns jsonb language sql as $$
  select tests.op('receipt.cancel', jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-0000000000c1', 'cancelledAt', '2026-12-13T15:00:00Z',
    'occurredAt', '2026-12-13T09:00:00Z', 'currency', 'UAH', 'lines', p_lines))
$$;

create function tests.cash_entry(p_kind text, p_amount bigint, p_note text) returns jsonb language sql as $$
  select tests.op('cashEntry.create', jsonb_build_object(
    'id', gen_random_uuid(), 'shiftId', 'aaaaaaaa-0000-4000-8000-0000000000a5', 'kind', p_kind,
    'amountMinor', p_amount, 'note', p_note, 'currency', 'UAH', 'occurredAt', '2026-12-13T12:00:00Z'))
$$;

create function tests.shift_audits() returns integer language sql as $$
  select count(*)::integer from public.audit_log where entity = 'shift'
$$;

insert into public.tenants (id, name) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'Shop A'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'Shop B');
insert into public.profiles (id, display_name) values
  ('aaaaaaaa-0000-4000-8000-00000000a001', 'A admin'),
  ('aaaaaaaa-0000-4000-8000-00000000a002', 'A staff'),
  ('bbbbbbbb-0000-4000-8000-00000000b001', 'B admin');
insert into public.memberships (tenant_id, user_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'admin'),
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

select is(tests.outcome(tests.op('receipt.create', jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-0000000000c1', 'shiftId', 'aaaaaaaa-0000-4000-8000-0000000000a5',
    'payments', jsonb_build_object('cashMinor', 87000, 'cardMinor', 0, 'transferMinor', 0), 'discountMinor', 0,
    'currency', 'UAH', 'occurredAt', '2026-12-13T09:00:00Z',
    'lines', jsonb_build_array(
      jsonb_build_object('id', 'aaaaaaaa-0000-4000-8000-0000000000d1', 'productId', 'aaaaaaaa-0000-4000-8000-0000000000f1',
        'quantityDelta', -1, 'unitPriceMinor', 29000, 'unitCostMinor', 18000),
      jsonb_build_object('id', 'aaaaaaaa-0000-4000-8000-0000000000d2', 'productId', 'aaaaaaaa-0000-4000-8000-0000000000f1',
        'quantityDelta', -2, 'unitPriceMinor', 29000, 'unitCostMinor', 18000))))),
  'accepted', 'staff sell a receipt of two lines');

-- ---------------------------------------------------------------------------
-- Staff: cash in and out, but no corrections.

select is(tests.outcome(tests.cash_entry('out', 5000, '  Постачальнику ')), 'accepted', 'staff take cash out');
select is(
  (select row(kind, amount_minor, note, created_by)::text from public.cash_entries),
  row('out', 5000::bigint, 'Постачальнику', 'aaaaaaaa-0000-4000-8000-00000000a002'::uuid)::text,
  'the entry keeps its kind, amount, trimmed note and who made it'
);
select is(tests.outcome(tests.cash_entry('in', 0, 'Розмін')), 'invalidPayload', 'an entry needs an amount');
select is(tests.outcome(tests.cash_entry('in', 1000, '  ')), 'invalidPayload', 'an entry needs a note');
select is(tests.outcome(tests.cash_entry('move', 1000, 'Розмін')), 'invalidPayload', 'an entry is in or out');
select is(tests.outcome(tests.op('shift.correct', jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-0000000000a5', 'openingCashMinor', 0))),
  'forbidden', 'staff cannot correct a shift');
select is(tests.outcome(tests.cancel(jsonb_build_array(
    tests.cancel_line('aaaaaaaa-0000-4000-8000-0000000000d1', 1), tests.cancel_line('aaaaaaaa-0000-4000-8000-0000000000d2', 2)))),
  'forbidden', 'staff cannot cancel a receipt');

-- ---------------------------------------------------------------------------
-- Admin: the shift's cash.

set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000a001';

select is(tests.outcome(tests.op('shift.correct', jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-0000000000a5', 'closingCashMinor', 80000))),
  'invalidPayload', 'the counted cash cannot be corrected before anyone counted it');
select is(tests.outcome(tests.op('shift.correct', jsonb_build_object('id', 'aaaaaaaa-0000-4000-8000-0000000000a5'))),
  'invalidPayload', 'a correction must change something');
select is(tests.outcome(tests.op('shift.correct', jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-0000000000a5', 'openingCashMinor', 40000))),
  'accepted', 'an admin corrects the opening cash');
select is(
  (select row(entity, action, actor_id, changes)::text from public.audit_log where entity = 'shift'),
  row('shift', 'correct', 'aaaaaaaa-0000-4000-8000-00000000a001'::uuid, '{"openingCashMinor": {"new": 40000, "old": 50000}}'::jsonb)::text,
  'the correction is audited with the old value and who made it'
);

set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000a002';
select is(tests.outcome(tests.op('shift.close', jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-0000000000a5', 'closingCashMinor', 80000, 'closedAt', '2026-12-13T18:00:00Z'))),
  'accepted', 'staff close the shift');

-- The audit log is for admins.
set local request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000a001';
select is(tests.shift_audits(), 1, 'an ordinary close is not audited');
select is(tests.outcome(tests.op('shift.correct', jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-0000000000a5', 'closingCashMinor', 81000))),
  'accepted', 'an admin corrects the counted cash once it was counted');
select is(
  (select row(opening_cash_minor, closing_cash_minor)::text from public.shifts where id = 'aaaaaaaa-0000-4000-8000-0000000000a5'),
  row(40000::bigint, 81000::bigint)::text,
  'the shift holds the corrected cash'
);
select is(
  (select changes from public.audit_log where entity = 'shift' and changes ? 'closingCashMinor'),
  '{"closingCashMinor": {"new": 81000, "old": 80000}}'::jsonb,
  'the counted cash correction is audited'
);

-- ---------------------------------------------------------------------------
-- Admin: the receipt's payments.

select is(tests.outcome(tests.op('receipt.correctPayments', jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-0000000000c1', 'payments', '{"cashMinor": 0, "cardMinor": 80000, "transferMinor": 0}'::jsonb))),
  'invalidPayload', 'the payments must add up to what was due');
select is(tests.outcome(tests.op('receipt.correctPayments', jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-0000000000c1', 'payments', '{"cashMinor": 7000, "cardMinor": 80000, "transferMinor": 0}'::jsonb))),
  'accepted', 'an admin corrects how a receipt was paid');
select is(
  (select changes from public.audit_log where entity = 'receipt' and action = 'correctPayments'),
  '{"payments": {"new": {"cardMinor": 80000, "cashMinor": 7000, "transferMinor": 0}, "old": {"cardMinor": 0, "cashMinor": 87000, "transferMinor": 0}}}'::jsonb,
  'the payment correction is audited, old and new'
);

-- ---------------------------------------------------------------------------
-- Admin: cancelling the receipt.

select is(tests.outcome(tests.cancel(jsonb_build_array(tests.cancel_line('aaaaaaaa-0000-4000-8000-0000000000d1', 1)))),
  'invalidPayload', 'a cancel must bring back every line');
select is(tests.outcome(tests.cancel(jsonb_build_array(
    tests.cancel_line('aaaaaaaa-0000-4000-8000-0000000000d1', 1),
    tests.cancel_line('aaaaaaaa-0000-4000-8000-0000000000d2', 2) || jsonb_build_object('id', gen_random_uuid())))),
  'invalidPayload', 'a cancel line''s id must come from its sale');
select is(tests.outcome(tests.cancel(jsonb_build_array(
    tests.cancel_line('aaaaaaaa-0000-4000-8000-0000000000d1', 1), tests.cancel_line('aaaaaaaa-0000-4000-8000-0000000000d2', 2)))),
  'accepted', 'an admin cancels the receipt');
select is(
  (select row(cancelled_at, cancelled_by)::text from public.receipts where id = 'aaaaaaaa-0000-4000-8000-0000000000c1'),
  row('2026-12-13T15:00:00Z'::timestamptz, 'aaaaaaaa-0000-4000-8000-00000000a001'::uuid)::text,
  'the receipt is marked cancelled by the admin'
);
select is(
  (select row(type, quantity_delta, unit_price_minor, unit_cost_minor, occurred_at, source_type, source_id)::text
   from public.stock_movements where id = tests.cancel_id('aaaaaaaa-0000-4000-8000-0000000000d2')),
  row('cancel', 2.000, 29000::bigint, 18000::bigint, '2026-12-13T09:00:00Z'::timestamptz, 'receipt', 'aaaaaaaa-0000-4000-8000-0000000000c1'::uuid)::text,
  'each line comes back as a cancel at the receipt''s time, its price and cost copied'
);
select is((select quantity from public.stock_levels where product_id = 'aaaaaaaa-0000-4000-8000-0000000000f1'),
  0.000, 'the goods are back in stock');

select is(tests.outcome(tests.cancel(jsonb_build_array(
    tests.cancel_line('aaaaaaaa-0000-4000-8000-0000000000d1', 1), tests.cancel_line('aaaaaaaa-0000-4000-8000-0000000000d2', 2)))),
  'accepted', 'cancelling it again (another admin, offline) is accepted');
select is(
  (select count(*)::integer from public.stock_movements where type = 'cancel')
  + (select count(*)::integer from public.audit_log where entity = 'receipt' and action = 'cancel'),
  3,
  'and changes nothing: two cancel lines, one audit entry'
);
select is(tests.outcome(tests.op('receipt.correctPayments', jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-0000000000c1', 'payments', '{"cashMinor": 87000, "cardMinor": 0, "transferMinor": 0}'::jsonb))),
  'accepted', 'a payment correction of a cancelled receipt is accepted');
select is((select card_minor from public.receipts where id = 'aaaaaaaa-0000-4000-8000-0000000000c1'), 80000::bigint,
  'and changes nothing');
select is(tests.outcome(tests.op('stock.move', jsonb_build_object(
    'id', gen_random_uuid(), 'productId', 'aaaaaaaa-0000-4000-8000-0000000000f1', 'type', 'cancel',
    'quantityDelta', 1, 'unitCostMinor', null, 'unitPriceMinor', null, 'currency', 'UAH', 'note', null,
    'occurredAt', '2026-12-13T09:00:00Z'))),
  'invalidPayload', 'a cancel cannot be recorded by hand');

-- ---------------------------------------------------------------------------
-- Pull, isolation and no direct writes.

select is(
  (select r - array['createdAt', 'updatedAt', 'tenantId', 'id'] from jsonb_array_elements(public.pull(null) -> 'changes' -> 'cashEntries') r),
  jsonb_build_object(
    'shiftId', 'aaaaaaaa-0000-4000-8000-0000000000a5', 'kind', 'out', 'amountMinor', 5000, 'note', 'Постачальнику',
    'currency', 'UAH', 'occurredAt', '2026-12-13T12:00:00.000000Z', 'createdBy', 'aaaaaaaa-0000-4000-8000-00000000a002',
    'deletedAt', null, 'version', 1
  ),
  'pull sends a cash entry in the contract''s shape'
);
select is(
  (select jsonb_build_object('cancelledAt', r -> 'cancelledAt', 'cancelledBy', r -> 'cancelledBy', 'payments', r -> 'payments')
   from jsonb_array_elements(public.pull(null) -> 'changes' -> 'receipts') r),
  jsonb_build_object('cancelledAt', '2026-12-13T15:00:00.000000Z', 'cancelledBy', 'aaaaaaaa-0000-4000-8000-00000000a001',
    'payments', jsonb_build_object('cashMinor', 7000, 'cardMinor', 80000, 'transferMinor', 0)),
  'pull sends a receipt''s cancellation and corrected payments'
);

set local request.jwt.claim.sub = 'bbbbbbbb-0000-4000-8000-00000000b001';

select is((select count(*)::integer from public.cash_entries), 0, 'another shop reads none of the cash entries');
select is(tests.outcome(tests.op('shift.correct', jsonb_build_object(
    'id', 'aaaaaaaa-0000-4000-8000-0000000000a5', 'openingCashMinor', 0))),
  'notFound', 'another shop cannot correct the shift');
select throws_ok(
  $$ insert into public.cash_entries (id, tenant_id, shift_id, kind, amount_minor, note, occurred_at, created_by, server_seq)
     values (gen_random_uuid(), 'bbbbbbbb-0000-4000-8000-000000000000', gen_random_uuid(), 'in', 1, 'x', now(), gen_random_uuid(), 1) $$,
  '42501',
  null,
  'clients cannot write cash entries directly'
);

select * from finish();
rollback;
