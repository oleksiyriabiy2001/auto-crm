-- AUD-1: admins receive the audit log through pull.
--
-- audit_log gets a server_seq from the shared sequence, so the one pull cursor
-- covers it. Audit rows are written inside the push transaction, under the
-- per-shop lock, so they commit in server_seq order like the synced tables.
-- The table stays insert-only and server-written: it has no updated_at,
-- deleted_at or version because an entry never changes.
--
-- The contract is camelCase, so a product edit now names its fields in
-- camelCase too ("salePriceMinor", not "sale_price_minor"), like adjustments
-- already do. Existing entries are converted.

-- ---------------------------------------------------------------------------
-- Field names in the contract's spelling: "sale_price_minor" -> "salePriceMinor".

create function private.camel_case(name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select string_agg(case when i = 1 then word else initcap(word) end, '' order by i)
  from unnest(string_to_array(name, '_')) with ordinality as parts(word, i)
$$;

revoke execute on function private.camel_case(text) from public;

create or replace function private.audit_product_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changes jsonb;
begin
  select jsonb_object_agg(private.camel_case(n.key), jsonb_build_object('old', o.value, 'new', n.value))
  into v_changes
  from jsonb_each(to_jsonb(new)) n
  join jsonb_each(to_jsonb(old)) o using (key)
  where n.value is distinct from o.value
    and n.key not in ('updated_at', 'version', 'server_seq');

  if v_changes is null then
    return null;
  end if;

  insert into public.audit_log (tenant_id, actor_id, entity, entity_id, action, changes)
  values (
    new.tenant_id,
    private.current_user_id(),
    'product',
    new.id,
    case
      when old.deleted_at is null and new.deleted_at is not null then 'delete'
      when old.deleted_at is not null and new.deleted_at is null then 'restore'
      else 'update'
    end,
    v_changes
  );
  return null;
end;
$$;

update public.audit_log
set changes = (
  select jsonb_object_agg(private.camel_case(key), value)
  from jsonb_each(changes)
)
where entity = 'product';

-- ---------------------------------------------------------------------------
-- server_seq: existing entries are numbered in the order they were written.

alter table public.audit_log add column server_seq bigint;

update public.audit_log a
set server_seq = numbered.seq
from (
  select id, nextval('private.server_seq') as seq
  from (select id from public.audit_log order by at, id) ordered
) numbered
where a.id = numbered.id;

alter table public.audit_log alter column server_seq set not null;

create index audit_log_tenant_id_server_seq_idx on public.audit_log (tenant_id, server_seq);

create trigger set_server_seq before insert on public.audit_log
  for each row execute function private.set_server_seq();

-- ---------------------------------------------------------------------------
-- pull(cursor): as before, plus the audit log for admins.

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
  -- The audit log is for admins only. RLS already hides it from staff; the
  -- check keeps staff pulls from scanning it at all.
  v_is_admin boolean := private.current_user_is_admin();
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

      select 'auditLog', a.server_seq, jsonb_build_object(
        'id', a.id, 'tenantId', a.tenant_id, 'actorId', a.actor_id, 'entity', a.entity,
        'entityId', a.entity_id, 'action', a.action, 'changes', a.changes,
        'at', private.iso(a.at)
      )
      from public.audit_log a
      where v_is_admin and a.tenant_id = v_tenant_id and a.server_seq > v_after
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
      'auditLog', coalesce(jsonb_agg(data order by seq) filter (where kind = 'auditLog' and n <= c_batch_size), '[]'::jsonb)
    ),
    'cursor', coalesce(max(seq) filter (where n <= c_batch_size), v_after)::text,
    'hasMore', count(*) > c_batch_size
  )
  into v_result
  from numbered;

  return v_result;
end;
$$;
