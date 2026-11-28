-- AUD-1: audit entries carry the actor's display name, so an admin's device
-- can show who made each change without syncing the shop's members. The name
-- is read when the entry is pulled; a later rename does not change entries a
-- device already has. Null when the profile is not readable to the caller
-- (RLS shows the profiles of people with a membership in the caller's shop).

create or replace function public.pull_audit_log(cursor text)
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
      'id', a.id, 'tenantId', a.tenant_id, 'actorId', a.actor_id, 'actorName', p.display_name,
      'entity', a.entity,
      'entityId', a.entity_id, 'action', a.action, 'changes', a.changes,
      'at', private.iso(a.at)
    ) as data
    from public.audit_log a
    left join public.profiles p on p.id = a.actor_id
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
