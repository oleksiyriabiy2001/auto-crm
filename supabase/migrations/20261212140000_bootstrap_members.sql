-- bootstrap(): as before, plus the shop's members (everyone who works or has
-- worked there), so the shift report can name who sold. Security invoker:
-- RLS already lets a member read their shop's memberships and its people's
-- profiles, and nothing of another shop.

create or replace function public.bootstrap()
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'tenant', jsonb_build_object('id', t.id, 'name', t.name, 'status', t.status),
    'profile', jsonb_build_object('id', p.id, 'displayName', p.display_name),
    'membership', jsonb_build_object(
      'id', m.id, 'tenantId', m.tenant_id, 'userId', m.user_id,
      'role', m.role, 'isActive', m.is_active
    ),
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object('userId', mp.id, 'displayName', mp.display_name) order by mp.display_name), '[]'::jsonb)
      from public.memberships mm
      join public.profiles mp on mp.id = mm.user_id
      where mm.tenant_id = m.tenant_id
    )
  )
  into v_result
  from public.memberships m
  join public.tenants t on t.id = m.tenant_id
  join public.profiles p on p.id = m.user_id
  where m.user_id = (select private.current_user_id()) and m.is_active;

  if v_result is null then
    raise exception 'no active membership' using errcode = '42501';
  end if;
  return v_result;
end;
$$;
