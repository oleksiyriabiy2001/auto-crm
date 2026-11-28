-- AUD-1, revised: the audit log gets its own pull stream.
--
-- 20261128120000 put the audit log in pull under the shared cursor. The local
-- database and its cursor belong to the shop, not the user, so on a device an
-- admin and a staff member share, the staff member's syncs moved the cursor
-- past entries only the admin may receive, and the admin never got them.
-- pull_audit_log has its own cursor, which only admins move.
--
-- audit_log keeps its server_seq (from the shared sequence, so it still
-- orders entries by commit) and the camelCase field names.

-- ---------------------------------------------------------------------------
-- pull(cursor): back to the synced tables only.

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
      'stockMovements', coalesce(jsonb_agg(data order by seq) filter (where kind = 'stockMovements' and n <= c_batch_size), '[]'::jsonb)
    ),
    'cursor', coalesce(max(seq) filter (where n <= c_batch_size), v_after)::text,
    'hasMore', count(*) > c_batch_size
  )
  into v_result
  from numbered;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- pull_audit_log(cursor): the shop's audit entries after the cursor, oldest
-- first, for admins. Staff get an empty page instead of an error: a demoted
-- user's device may still ask until its next bootstrap, and an error would stop
-- the rest of its sync. Security invoker, so RLS also limits it to admins of
-- the caller's shop.

create function public.pull_audit_log(cursor text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  c_batch_size constant integer := 1000;
  v_tenant_id uuid := private.current_tenant_id();
  v_after bigint := coalesce(pull_audit_log.cursor::bigint, 0);
  v_result jsonb;
begin
  if v_tenant_id is null then
    raise exception 'no active membership' using errcode = '42501';
  end if;
  if (select status from public.tenants where id = v_tenant_id) <> 'active' then
    raise exception 'tenant suspended' using errcode = '42501';
  end if;
  if not private.current_user_is_admin() then
    return jsonb_build_object('entries', '[]'::jsonb, 'cursor', v_after::text, 'hasMore', false);
  end if;

  with batch as (
    select a.server_seq as seq, jsonb_build_object(
      'id', a.id, 'tenantId', a.tenant_id, 'actorId', a.actor_id, 'entity', a.entity,
      'entityId', a.entity_id, 'action', a.action, 'changes', a.changes,
      'at', private.iso(a.at)
    ) as data
    from public.audit_log a
    where a.tenant_id = v_tenant_id and a.server_seq > v_after
    order by a.server_seq
    limit c_batch_size + 1
  ),
  numbered as (
    select seq, data, row_number() over (order by seq) as n
    from batch
  )
  select jsonb_build_object(
    'entries', coalesce(jsonb_agg(data order by seq) filter (where n <= c_batch_size), '[]'::jsonb),
    'cursor', coalesce(max(seq) filter (where n <= c_batch_size), v_after)::text,
    'hasMore', count(*) > c_batch_size
  )
  into v_result
  from numbered;

  return v_result;
end;
$$;

revoke execute on function public.pull_audit_log(text) from public, anon;
grant execute on function public.pull_audit_log(text) to authenticated;
