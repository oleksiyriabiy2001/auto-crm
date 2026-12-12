-- Cash registers and shifts, part A (non-fiscal): registers, one shift per
-- register per shop day, and receipts (a sale to one customer, with its
-- payment method and seller). See packages/core/src/shifts.ts.
--
-- A receipt's lines are ordinary `sale` movements whose source_type is
-- 'receipt' and source_id the receipt, so stock stays the sum of the ledger.
-- A shift's id is derived from its register and day (UUIDv5), so two devices
-- that open it offline send the same id and the second opening joins the
-- first. Late sales are not rejected or stored as such: the report computes
-- them from the timestamps.
--
-- Redefines role_can, apply_operation and pull.

create schema if not exists extensions;
create extension if not exists "uuid-ossp" with schema extensions;

-- ---------------------------------------------------------------------------
-- Shops turn shifts on in their settings.

alter table public.shop_settings add column shifts_enabled boolean not null default false;

-- ---------------------------------------------------------------------------
-- Tables

create table public.cash_registers (
  id uuid primary key,
  tenant_id uuid not null references public.tenants (id),
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version integer not null default 1 check (version > 0),
  server_seq bigint not null,
  constraint cash_registers_tenant_id_id_key unique (tenant_id, id)
);
create index cash_registers_tenant_id_server_seq_idx on public.cash_registers (tenant_id, server_seq);

-- Never deleted. A shift left open counts as closed at midnight (shiftState).
create table public.shifts (
  id uuid primary key,
  tenant_id uuid not null references public.tenants (id),
  register_id uuid not null,
  day date not null,
  opened_at timestamptz not null,
  opened_by uuid not null,
  opening_cash_minor bigint not null check (opening_cash_minor >= 0),
  currency text not null default 'UAH' check (currency in ('UAH')),
  closed_at timestamptz,
  closed_by uuid,
  closing_cash_minor bigint check (closing_cash_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz check (deleted_at is null),
  version integer not null default 1 check (version > 0),
  server_seq bigint not null,
  constraint shifts_tenant_id_id_key unique (tenant_id, id),
  -- One shift per register per day.
  constraint shifts_register_day_key unique (tenant_id, register_id, day),
  -- A close sets all three together.
  constraint shifts_close_check check (
    (closed_at is null) = (closed_by is null) and (closed_at is null) = (closing_cash_minor is null)
  ),
  foreign key (tenant_id, register_id) references public.cash_registers (tenant_id, id)
);
create index shifts_tenant_id_server_seq_idx on public.shifts (tenant_id, server_seq);

-- Never edited or deleted; the seller is created_by.
create table public.receipts (
  id uuid primary key,
  tenant_id uuid not null references public.tenants (id),
  shift_id uuid not null,
  payment_method text not null check (payment_method in ('cash', 'card', 'transfer')),
  currency text not null default 'UAH' check (currency in ('UAH')),
  occurred_at timestamptz not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz check (deleted_at is null),
  version integer not null default 1 check (version > 0),
  server_seq bigint not null,
  constraint receipts_tenant_id_id_key unique (tenant_id, id),
  foreign key (tenant_id, shift_id) references public.shifts (tenant_id, id)
);
create index receipts_tenant_id_shift_id_idx on public.receipts (tenant_id, shift_id);
create index receipts_tenant_id_server_seq_idx on public.receipts (tenant_id, server_seq);

create trigger set_server_seq before insert or update on public.cash_registers
  for each row execute function private.set_server_seq();
create trigger set_server_seq before insert or update on public.shifts
  for each row execute function private.set_server_seq();
create trigger set_server_seq before insert or update on public.receipts
  for each row execute function private.set_server_seq();
create trigger set_updated_at before update on public.cash_registers
  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.shifts
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Access: members read their own shop's rows; only push writes them.

alter table public.cash_registers enable row level security;
alter table public.shifts enable row level security;
alter table public.receipts enable row level security;

revoke all on public.cash_registers, public.shifts, public.receipts from anon, authenticated, service_role;
grant select on public.cash_registers, public.shifts, public.receipts to authenticated;

create policy "Members read their shop's registers"
  on public.cash_registers for select to authenticated
  using (tenant_id = (select private.current_tenant_id()));

create policy "Members read their shop's shifts"
  on public.shifts for select to authenticated
  using (tenant_id = (select private.current_tenant_id()));

create policy "Members read their shop's receipts"
  on public.receipts for select to authenticated
  using (tenant_id = (select private.current_tenant_id()));

-- ---------------------------------------------------------------------------
-- role_can and apply_operation: registers, shifts and receipts.

create or replace function private.role_can(p_role text, p_capability text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_capability
    when 'createProduct' then true
    when 'addBarcode' then true
    when 'recordMovement' then true
    when 'workShifts' then true
    when 'editProduct' then p_role in ('admin', 'super_admin')
    when 'deleteProduct' then p_role in ('admin', 'super_admin')
    when 'adjustStock' then p_role in ('admin', 'super_admin')
    when 'manageCategories' then p_role in ('admin', 'super_admin')
    when 'manageSettings' then p_role in ('admin', 'super_admin')
    when 'manageRegisters' then p_role in ('admin', 'super_admin')
    else false
  end
$$;

create or replace function private.apply_operation(
  p_operation jsonb,
  p_operation_id uuid,
  p_user_id uuid,
  p_tenant_id uuid,
  p_role text
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_type text := p_operation ->> 'type';
  v_payload jsonb := p_operation -> 'payload';
  v_id uuid;
  v_capability text;
  v_changes jsonb;
  v_quantity numeric;
  v_constraint text;
  v_barcode jsonb;
  v_parent_id uuid;
  v_line jsonb;
  v_register_id uuid;
  v_day date;
begin
  if exists (select 1 from private.sync_operations where id = p_operation_id) then
    return private.push_result(p_operation_id, 'duplicate');
  end if;

  if jsonb_typeof(v_payload) is distinct from 'object' then
    return private.push_result(p_operation_id, 'rejected', 'invalidPayload');
  end if;

  v_capability := case v_type
    when 'category.create' then 'manageCategories'
    when 'category.update' then 'manageCategories'
    when 'category.delete' then 'manageCategories'
    when 'category.restore' then 'manageCategories'
    when 'product.create' then 'createProduct'
    when 'product.update' then 'editProduct'
    when 'product.delete' then 'deleteProduct'
    when 'product.restore' then 'deleteProduct'
    when 'barcode.add' then 'addBarcode'
    when 'barcode.remove' then 'editProduct'
    when 'settings.update' then 'manageSettings'
    when 'register.create' then 'manageRegisters'
    when 'register.update' then 'manageRegisters'
    when 'register.delete' then 'manageRegisters'
    when 'shift.open' then 'workShifts'
    when 'shift.close' then 'workShifts'
    when 'receipt.create' then 'recordMovement'
    when 'stock.move' then
      case v_payload ->> 'type'
        when 'receive' then 'recordMovement'
        when 'sale' then 'recordMovement'
        when 'consume' then 'recordMovement'
        when 'initial' then 'adjustStock'
        when 'adjustment' then 'adjustStock'
        when 'write_off' then 'adjustStock'
      end
  end;

  if v_capability is null then
    return private.push_result(p_operation_id, 'rejected', 'invalidPayload');
  end if;

  if not private.role_can(p_role, v_capability) then
    return private.push_result(p_operation_id, 'rejected', 'forbidden');
  end if;

  -- Every rejection inside this block must come before the first write, or
  -- return through an exception: a plain return keeps the writes.
  begin
    v_id := (v_payload ->> 'id')::uuid;
    if v_id is null then
      return private.push_result(p_operation_id, 'rejected', 'invalidPayload');
    end if;

    -- Edits, deletes and restores carry the version they were based on.
    if v_type in (
      'category.update', 'category.delete', 'category.restore',
      'product.update', 'product.delete', 'product.restore',
      'settings.update', 'register.update', 'register.delete'
    )
      and (p_operation ->> 'baseVersion')::integer is null then
      return private.push_result(p_operation_id, 'rejected', 'invalidPayload');
    end if;

    case v_type
      when 'category.create' then
        -- A new subcategory goes under a live category of the same shop.
        v_parent_id := (v_payload ->> 'parentId')::uuid;
        if v_parent_id is not null and not exists (
          select 1 from public.categories
          where id = v_parent_id and tenant_id = p_tenant_id and deleted_at is null
        ) then
          return private.push_result(p_operation_id, 'rejected', 'notFound');
        end if;

        insert into public.categories (id, tenant_id, name, parent_id)
        values (v_id, p_tenant_id, v_payload ->> 'name', v_parent_id);

      when 'category.update' then
        v_changes := v_payload -> 'changes';
        if jsonb_typeof(v_changes) is distinct from 'object' or v_changes = '{}'::jsonb then
          return private.push_result(p_operation_id, 'rejected', 'invalidPayload');
        end if;

        if not exists (select 1 from public.categories where id = v_id and tenant_id = p_tenant_id) then
          return private.push_result(p_operation_id, 'rejected', 'notFound');
        end if;

        v_parent_id := (v_changes ->> 'parentId')::uuid;
        if v_parent_id is not null then
          if not exists (
            select 1 from public.categories
            where id = v_parent_id and tenant_id = p_tenant_id and deleted_at is null
          ) then
            return private.push_result(p_operation_id, 'rejected', 'notFound');
          end if;

          -- createsCategoryCycle: the new parent must not be the category or
          -- one of its descendants. Pushes are serialised per shop, so two
          -- offline moves cannot both pass this check. UNION stops on a loop.
          if exists (
            with recursive ancestors (id, parent_id) as (
              select c.id, c.parent_id from public.categories c
              where c.id = v_parent_id and c.tenant_id = p_tenant_id
              union
              select c.id, c.parent_id from public.categories c
              join ancestors a on c.id = a.parent_id
              where c.tenant_id = p_tenant_id
            )
            select 1 from ancestors where id = v_id
          ) then
            return private.push_result(p_operation_id, 'rejected', 'categoryCycle');
          end if;
        end if;

        -- Last write wins, as for products.
        update public.categories set
          name = case when v_changes ? 'name' then v_changes ->> 'name' else name end,
          parent_id = case when v_changes ? 'parentId' then v_parent_id else parent_id end,
          version = version + 1
        where id = v_id and tenant_id = p_tenant_id;

      when 'category.delete', 'category.restore' then
        if not exists (select 1 from public.categories where id = v_id and tenant_id = p_tenant_id) then
          return private.push_result(p_operation_id, 'rejected', 'notFound');
        end if;

        -- Products and subcategories keep their reference, so a restore brings
        -- the tree back. Deleting a deleted category is a no-op, as for products.
        update public.categories set
          deleted_at = case when v_type = 'category.delete' then now() end,
          version = version + 1
        where id = v_id
          and tenant_id = p_tenant_id
          and (deleted_at is null) = (v_type = 'category.delete');

      when 'product.create' then
        if jsonb_typeof(v_payload -> 'barcodes') is distinct from 'array' then
          return private.push_result(p_operation_id, 'rejected', 'invalidPayload');
        end if;

        insert into public.products (
          id, tenant_id, sku, name, description, category_id, unit,
          cost_price_minor, sale_price_minor, currency, min_stock, location_note, is_active
        ) values (
          v_id,
          p_tenant_id,
          v_payload ->> 'sku',
          v_payload ->> 'name',
          v_payload ->> 'description',
          (v_payload ->> 'categoryId')::uuid,
          v_payload ->> 'unit',
          (v_payload ->> 'costPriceMinor')::bigint,
          (v_payload ->> 'salePriceMinor')::bigint,
          v_payload ->> 'currency',
          private.to_quantity(v_payload ->> 'minStock'),
          v_payload ->> 'locationNote',
          (v_payload ->> 'isActive')::boolean
        );

        for v_barcode in select value from jsonb_array_elements(v_payload -> 'barcodes') loop
          insert into public.product_barcodes (id, tenant_id, product_id, barcode, symbology)
          values (
            (v_barcode ->> 'id')::uuid,
            p_tenant_id,
            v_id,
            v_barcode ->> 'barcode',
            v_barcode ->> 'symbology'
          );
        end loop;

      when 'product.update' then
        v_changes := v_payload -> 'changes';
        if jsonb_typeof(v_changes) is distinct from 'object' or v_changes = '{}'::jsonb then
          return private.push_result(p_operation_id, 'rejected', 'invalidPayload');
        end if;

        -- Last write wins: the edit applies whatever the current version is.
        update public.products set
          sku = case when v_changes ? 'sku' then v_changes ->> 'sku' else sku end,
          name = case when v_changes ? 'name' then v_changes ->> 'name' else name end,
          description = case when v_changes ? 'description' then v_changes ->> 'description' else description end,
          category_id = case when v_changes ? 'categoryId' then (v_changes ->> 'categoryId')::uuid else category_id end,
          unit = case when v_changes ? 'unit' then v_changes ->> 'unit' else unit end,
          cost_price_minor = case when v_changes ? 'costPriceMinor' then (v_changes ->> 'costPriceMinor')::bigint else cost_price_minor end,
          sale_price_minor = case when v_changes ? 'salePriceMinor' then (v_changes ->> 'salePriceMinor')::bigint else sale_price_minor end,
          currency = case when v_changes ? 'currency' then v_changes ->> 'currency' else currency end,
          min_stock = case when v_changes ? 'minStock' then private.to_quantity(v_changes ->> 'minStock') else min_stock end,
          location_note = case when v_changes ? 'locationNote' then v_changes ->> 'locationNote' else location_note end,
          is_active = case when v_changes ? 'isActive' then (v_changes ->> 'isActive')::boolean else is_active end,
          version = version + 1
        where id = v_id and tenant_id = p_tenant_id;

        if not found then
          return private.push_result(p_operation_id, 'rejected', 'notFound');
        end if;

      when 'product.delete', 'product.restore' then
        if not exists (select 1 from public.products where id = v_id and tenant_id = p_tenant_id) then
          return private.push_result(p_operation_id, 'rejected', 'notFound');
        end if;

        -- Deleting a deleted product (or restoring a live one) is a no-op.
        update public.products set
          deleted_at = case when v_type = 'product.delete' then now() end,
          version = version + 1
        where id = v_id
          and tenant_id = p_tenant_id
          and (deleted_at is null) = (v_type = 'product.delete');

      when 'barcode.add' then
        if not exists (
          select 1 from public.products
          where id = (v_payload ->> 'productId')::uuid and tenant_id = p_tenant_id and deleted_at is null
        ) then
          return private.push_result(p_operation_id, 'rejected', 'notFound');
        end if;

        insert into public.product_barcodes (id, tenant_id, product_id, barcode, symbology)
        values (
          v_id,
          p_tenant_id,
          (v_payload ->> 'productId')::uuid,
          v_payload ->> 'barcode',
          v_payload ->> 'symbology'
        );

      when 'barcode.remove' then
        if not exists (select 1 from public.product_barcodes where id = v_id and tenant_id = p_tenant_id) then
          return private.push_result(p_operation_id, 'rejected', 'notFound');
        end if;

        update public.product_barcodes set deleted_at = now(), version = version + 1
        where id = v_id and tenant_id = p_tenant_id and deleted_at is null;

      when 'stock.move' then
        v_quantity := private.to_quantity(v_payload ->> 'quantityDelta');

        -- validateMovement: no zero, sign by type, adjustments need a note.
        if v_quantity is null
          or v_quantity = 0
          or (v_payload ->> 'type' in ('initial', 'receive') and v_quantity < 0)
          or (v_payload ->> 'type' in ('sale', 'consume', 'write_off') and v_quantity > 0)
          or (v_payload ->> 'type' = 'adjustment' and coalesce(btrim(v_payload ->> 'note'), '') = '') then
          return private.push_result(p_operation_id, 'rejected', 'invalidPayload');
        end if;

        -- A sale of a deleted product still happened, so deleted products count.
        if not exists (
          select 1 from public.products
          where id = (v_payload ->> 'productId')::uuid and tenant_id = p_tenant_id
        ) then
          return private.push_result(p_operation_id, 'rejected', 'notFound');
        end if;

        insert into public.stock_movements (
          id, tenant_id, product_id, type, quantity_delta, unit_cost_minor, unit_price_minor,
          currency, note, occurred_at, created_by, device_id
        ) values (
          v_id,
          p_tenant_id,
          (v_payload ->> 'productId')::uuid,
          v_payload ->> 'type',
          v_quantity,
          (v_payload ->> 'unitCostMinor')::bigint,
          (v_payload ->> 'unitPriceMinor')::bigint,
          v_payload ->> 'currency',
          v_payload ->> 'note',
          (v_payload ->> 'occurredAt')::timestamptz,
          p_user_id,
          (p_operation ->> 'deviceId')::uuid
        );

      when 'settings.update' then
        v_changes := v_payload -> 'changes';
        if jsonb_typeof(v_changes) is distinct from 'object' or v_changes = '{}'::jsonb then
          return private.push_result(p_operation_id, 'rejected', 'invalidPayload');
        end if;

        -- Last write wins per field, as for products. The table's checks
        -- reject a bad tax ID, IBAN or email as invalidPayload.
        update public.shop_settings set
          display_name = case when v_changes ? 'displayName' then v_changes ->> 'displayName' else display_name end,
          legal_name = case when v_changes ? 'legalName' then v_changes ->> 'legalName' else legal_name end,
          address = case when v_changes ? 'address' then v_changes ->> 'address' else address end,
          phone = case when v_changes ? 'phone' then v_changes ->> 'phone' else phone end,
          email = case when v_changes ? 'email' then v_changes ->> 'email' else email end,
          tax_id = case when v_changes ? 'taxId' then v_changes ->> 'taxId' else tax_id end,
          iban = case when v_changes ? 'iban' then v_changes ->> 'iban' else iban end,
          default_min_stock = case when v_changes ? 'defaultMinStock' then private.to_quantity(v_changes ->> 'defaultMinStock') else default_min_stock end,
          shifts_enabled = case when v_changes ? 'shiftsEnabled' then (v_changes ->> 'shiftsEnabled')::boolean else shifts_enabled end,
          version = version + 1
        where id = v_id and tenant_id = p_tenant_id;

        if not found then
          return private.push_result(p_operation_id, 'rejected', 'notFound');
        end if;

      when 'register.create' then
        insert into public.cash_registers (id, tenant_id, name)
        values (v_id, p_tenant_id, v_payload ->> 'name');

      when 'register.update' then
        v_changes := v_payload -> 'changes';
        if jsonb_typeof(v_changes) is distinct from 'object' or v_changes = '{}'::jsonb then
          return private.push_result(p_operation_id, 'rejected', 'invalidPayload');
        end if;

        -- Last write wins, as for products.
        update public.cash_registers set
          name = case when v_changes ? 'name' then v_changes ->> 'name' else name end,
          version = version + 1
        where id = v_id and tenant_id = p_tenant_id;

        if not found then
          return private.push_result(p_operation_id, 'rejected', 'notFound');
        end if;

      when 'register.delete' then
        if not exists (select 1 from public.cash_registers where id = v_id and tenant_id = p_tenant_id) then
          return private.push_result(p_operation_id, 'rejected', 'notFound');
        end if;

        -- Its shifts and receipts stay. Deleting a deleted register is a no-op.
        update public.cash_registers set deleted_at = now(), version = version + 1
        where id = v_id and tenant_id = p_tenant_id and deleted_at is null;

      when 'shift.open' then
        v_register_id := (v_payload ->> 'registerId')::uuid;
        v_day := (v_payload ->> 'day')::date;
        if not exists (
          select 1 from public.cash_registers
          where id = v_register_id and tenant_id = p_tenant_id and deleted_at is null
        ) then
          return private.push_result(p_operation_id, 'rejected', 'notFound');
        end if;

        -- shiftId in packages/core/src/shifts.ts: a UUIDv5 of the register and
        -- the day, so every device opening this shift sends the same id.
        if v_id is distinct from extensions.uuid_generate_v5(
          '649c8ab6-3376-40fb-a171-afcb6050b96a', v_register_id::text || '/' || v_day::text
        ) then
          return private.push_result(p_operation_id, 'rejected', 'invalidPayload');
        end if;

        -- Opening an open shift joins it: the first opening and its cash stay.
        insert into public.shifts (
          id, tenant_id, register_id, day, opened_at, opened_by, opening_cash_minor, currency
        ) values (
          v_id,
          p_tenant_id,
          v_register_id,
          v_day,
          (v_payload ->> 'openedAt')::timestamptz,
          p_user_id,
          (v_payload ->> 'openingCashMinor')::bigint,
          v_payload ->> 'currency'
        )
        on conflict (id) do nothing;

      when 'shift.close' then
        if not exists (select 1 from public.shifts where id = v_id and tenant_id = p_tenant_id) then
          return private.push_result(p_operation_id, 'rejected', 'notFound');
        end if;

        -- Closing a closed shift changes nothing: the first close stays.
        update public.shifts set
          closed_at = (v_payload ->> 'closedAt')::timestamptz,
          closed_by = p_user_id,
          closing_cash_minor = (v_payload ->> 'closingCashMinor')::bigint,
          version = version + 1
        where id = v_id and tenant_id = p_tenant_id and closed_at is null;

      when 'receipt.create' then
        -- A sale into a closed shift still happened, so the shift's state
        -- does not matter here; the report marks it as late.
        if not exists (
          select 1 from public.shifts where id = (v_payload ->> 'shiftId')::uuid and tenant_id = p_tenant_id
        ) then
          return private.push_result(p_operation_id, 'rejected', 'notFound');
        end if;
        if jsonb_typeof(v_payload -> 'lines') is distinct from 'array' or jsonb_array_length(v_payload -> 'lines') = 0 then
          return private.push_result(p_operation_id, 'rejected', 'invalidPayload');
        end if;

        -- Every line is checked before the first write.
        for v_line in select value from jsonb_array_elements(v_payload -> 'lines') loop
          v_quantity := private.to_quantity(v_line ->> 'quantityDelta');
          if v_quantity is null or v_quantity >= 0 then
            return private.push_result(p_operation_id, 'rejected', 'invalidPayload');
          end if;
          -- A deleted product still sells, as for stock.move.
          if not exists (
            select 1 from public.products where id = (v_line ->> 'productId')::uuid and tenant_id = p_tenant_id
          ) then
            return private.push_result(p_operation_id, 'rejected', 'notFound');
          end if;
        end loop;

        insert into public.receipts (id, tenant_id, shift_id, payment_method, currency, occurred_at, created_by)
        values (
          v_id,
          p_tenant_id,
          (v_payload ->> 'shiftId')::uuid,
          v_payload ->> 'paymentMethod',
          v_payload ->> 'currency',
          (v_payload ->> 'occurredAt')::timestamptz,
          p_user_id
        );

        for v_line in select value from jsonb_array_elements(v_payload -> 'lines') loop
          insert into public.stock_movements (
            id, tenant_id, product_id, type, quantity_delta, unit_cost_minor, unit_price_minor,
            currency, note, occurred_at, created_by, device_id, source_type, source_id
          ) values (
            (v_line ->> 'id')::uuid,
            p_tenant_id,
            (v_line ->> 'productId')::uuid,
            'sale',
            private.to_quantity(v_line ->> 'quantityDelta'),
            (v_line ->> 'unitCostMinor')::bigint,
            (v_line ->> 'unitPriceMinor')::bigint,
            v_payload ->> 'currency',
            null,
            (v_payload ->> 'occurredAt')::timestamptz,
            p_user_id,
            (p_operation ->> 'deviceId')::uuid,
            'receipt',
            v_id
          );
        end loop;
    end case;

    insert into private.sync_operations (id, tenant_id, user_id, type)
    values (p_operation_id, p_tenant_id, p_user_id, v_type);

    return private.push_result(p_operation_id, 'accepted');
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      return private.push_result(
        p_operation_id,
        'rejected',
        case v_constraint
          when 'product_barcodes_barcode_key' then 'barcodeConflict'
          when 'products_sku_key' then 'skuConflict'
          else 'invalidPayload'
        end
      );
    -- Bad casts, out-of-range numbers, failed checks, missing required fields
    -- and references to rows outside the shop.
    when data_exception or integrity_constraint_violation then
      return private.push_result(p_operation_id, 'rejected', 'invalidPayload');
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- pull(cursor): as before, plus registers, shifts and receipts, and the
-- settings' shiftsEnabled.

create or replace function public.pull(cursor text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  c_batch_size constant integer := 1000;
  v_tenant_id uuid := private.current_tenant_id();
  v_after bigint := coalesce(pull.cursor::bigint, 0);
  v_result jsonb;
begin
  if v_tenant_id is null then
    raise exception 'no active membership' using errcode = '42501';
  end if;
  if (select status from public.tenants where id = v_tenant_id) <> 'active' then
    raise exception 'tenant suspended' using errcode = '42501';
  end if;

  with batch as (
    select kind, seq, data
    from (
      select 'categories' as kind, c.server_seq as seq, jsonb_build_object(
        'id', c.id, 'tenantId', c.tenant_id, 'name', c.name, 'parentId', c.parent_id,
        'createdAt', private.iso(c.created_at), 'updatedAt', private.iso(c.updated_at),
        'deletedAt', private.iso(c.deleted_at), 'version', c.version
      ) as data
      from public.categories c
      where c.tenant_id = v_tenant_id and c.server_seq > v_after

      union all

      select 'products', p.server_seq, jsonb_build_object(
        'id', p.id, 'tenantId', p.tenant_id, 'sku', p.sku, 'name', p.name,
        'description', p.description, 'categoryId', p.category_id, 'unit', p.unit,
        'costPriceMinor', p.cost_price_minor, 'salePriceMinor', p.sale_price_minor,
        'currency', p.currency, 'minStock', p.min_stock, 'locationNote', p.location_note,
        'isActive', p.is_active,
        'createdAt', private.iso(p.created_at), 'updatedAt', private.iso(p.updated_at),
        'deletedAt', private.iso(p.deleted_at), 'version', p.version
      )
      from public.products p
      where p.tenant_id = v_tenant_id and p.server_seq > v_after

      union all

      select 'productBarcodes', b.server_seq, jsonb_build_object(
        'id', b.id, 'tenantId', b.tenant_id, 'productId', b.product_id,
        'barcode', b.barcode, 'symbology', b.symbology,
        'createdAt', private.iso(b.created_at), 'updatedAt', private.iso(b.updated_at),
        'deletedAt', private.iso(b.deleted_at), 'version', b.version
      )
      from public.product_barcodes b
      where b.tenant_id = v_tenant_id and b.server_seq > v_after

      union all

      select 'stockMovements', s.server_seq, jsonb_build_object(
        'id', s.id, 'tenantId', s.tenant_id, 'productId', s.product_id, 'type', s.type,
        'quantityDelta', s.quantity_delta, 'unitCostMinor', s.unit_cost_minor,
        'unitPriceMinor', s.unit_price_minor, 'currency', s.currency, 'note', s.note,
        'occurredAt', private.iso(s.occurred_at), 'createdBy', s.created_by,
        'deviceId', s.device_id, 'sourceType', s.source_type, 'sourceId', s.source_id,
        'createdAt', private.iso(s.created_at), 'updatedAt', private.iso(s.updated_at),
        'deletedAt', private.iso(s.deleted_at), 'version', s.version
      )
      from public.stock_movements s
      where s.tenant_id = v_tenant_id and s.server_seq > v_after

      union all

      select 'shopSettings', ss.server_seq, jsonb_build_object(
        'id', ss.id, 'tenantId', ss.tenant_id, 'displayName', ss.display_name,
        'legalName', ss.legal_name, 'address', ss.address, 'phone', ss.phone,
        'email', ss.email, 'taxId', ss.tax_id, 'iban', ss.iban,
        'defaultMinStock', ss.default_min_stock, 'shiftsEnabled', ss.shifts_enabled,
        'createdAt', private.iso(ss.created_at), 'updatedAt', private.iso(ss.updated_at),
        'deletedAt', private.iso(ss.deleted_at), 'version', ss.version
      )
      from public.shop_settings ss
      where ss.tenant_id = v_tenant_id and ss.server_seq > v_after

      union all

      select 'cashRegisters', cr.server_seq, jsonb_build_object(
        'id', cr.id, 'tenantId', cr.tenant_id, 'name', cr.name,
        'createdAt', private.iso(cr.created_at), 'updatedAt', private.iso(cr.updated_at),
        'deletedAt', private.iso(cr.deleted_at), 'version', cr.version
      )
      from public.cash_registers cr
      where cr.tenant_id = v_tenant_id and cr.server_seq > v_after

      union all

      select 'shifts', sh.server_seq, jsonb_build_object(
        'id', sh.id, 'tenantId', sh.tenant_id, 'registerId', sh.register_id, 'day', sh.day::text,
        'openedAt', private.iso(sh.opened_at), 'openedBy', sh.opened_by,
        'openingCashMinor', sh.opening_cash_minor, 'currency', sh.currency,
        'closedAt', private.iso(sh.closed_at), 'closedBy', sh.closed_by,
        'closingCashMinor', sh.closing_cash_minor,
        'createdAt', private.iso(sh.created_at), 'updatedAt', private.iso(sh.updated_at),
        'deletedAt', private.iso(sh.deleted_at), 'version', sh.version
      )
      from public.shifts sh
      where sh.tenant_id = v_tenant_id and sh.server_seq > v_after

      union all

      select 'receipts', r.server_seq, jsonb_build_object(
        'id', r.id, 'tenantId', r.tenant_id, 'shiftId', r.shift_id,
        'paymentMethod', r.payment_method, 'currency', r.currency,
        'occurredAt', private.iso(r.occurred_at), 'createdBy', r.created_by,
        'createdAt', private.iso(r.created_at), 'updatedAt', private.iso(r.updated_at),
        'deletedAt', private.iso(r.deleted_at), 'version', r.version
      )
      from public.receipts r
      where r.tenant_id = v_tenant_id and r.server_seq > v_after
    ) changes
    order by seq
    limit c_batch_size + 1
  ),
  numbered as (
    select kind, seq, data, row_number() over (order by seq) as n
    from batch
  )
  select jsonb_build_object(
    'changes', jsonb_build_object(
      'categories', coalesce(jsonb_agg(data order by seq) filter (where kind = 'categories' and n <= c_batch_size), '[]'::jsonb),
      'products', coalesce(jsonb_agg(data order by seq) filter (where kind = 'products' and n <= c_batch_size), '[]'::jsonb),
      'productBarcodes', coalesce(jsonb_agg(data order by seq) filter (where kind = 'productBarcodes' and n <= c_batch_size), '[]'::jsonb),
      'stockMovements', coalesce(jsonb_agg(data order by seq) filter (where kind = 'stockMovements' and n <= c_batch_size), '[]'::jsonb),
      'shopSettings', coalesce(jsonb_agg(data order by seq) filter (where kind = 'shopSettings' and n <= c_batch_size), '[]'::jsonb),
      'cashRegisters', coalesce(jsonb_agg(data order by seq) filter (where kind = 'cashRegisters' and n <= c_batch_size), '[]'::jsonb),
      'shifts', coalesce(jsonb_agg(data order by seq) filter (where kind = 'shifts' and n <= c_batch_size), '[]'::jsonb),
      'receipts', coalesce(jsonb_agg(data order by seq) filter (where kind = 'receipts' and n <= c_batch_size), '[]'::jsonb)
    ),
    'cursor', coalesce(max(seq) filter (where n <= c_batch_size), v_after)::text,
    'hasMore', count(*) > c_batch_size
  )
  into v_result
  from numbered;

  return v_result;
end;
$$;
