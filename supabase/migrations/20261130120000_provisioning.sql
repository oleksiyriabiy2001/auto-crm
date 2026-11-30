-- Provisioning (SPEC "Tenancy, roles and provisioning", "Platform owner tasks"):
-- the platform owner's script creates shops and their people with the secret
-- key. The auth account is created first through the Auth admin API; each
-- function then writes the rest in one transaction, so a shop is never left
-- half-created. Security invoker: service_role already has the table grants,
-- and no other role may execute these.

create function public.provision_shop(p_user_id uuid, p_shop_name text, p_display_name text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_tenant_id uuid;
begin
  insert into public.tenants (name) values (btrim(p_shop_name))
  returning id into v_tenant_id;
  insert into public.profiles (id, display_name) values (p_user_id, btrim(p_display_name));
  insert into public.memberships (tenant_id, user_id, role) values (v_tenant_id, p_user_id, 'super_admin');
  return v_tenant_id;
end;
$$;

-- Until USR-2 (staff management in the app), the platform owner adds a shop's
-- admins and staff. The super admin is created only with the shop.
create function public.add_shop_member(p_tenant_id uuid, p_user_id uuid, p_display_name text, p_role text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_role is null or p_role not in ('admin', 'staff') then
    raise exception 'role must be admin or staff' using errcode = '22023';
  end if;
  insert into public.profiles (id, display_name) values (p_user_id, btrim(p_display_name));
  insert into public.memberships (tenant_id, user_id, role) values (p_tenant_id, p_user_id, p_role);
end;
$$;

-- Suspend or reactivate a shop. push, pull and pull_audit_log check the status
-- on every call.
create function public.set_shop_status(p_tenant_id uuid, p_status text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.tenants set status = p_status where id = p_tenant_id;
  if not found then
    raise exception 'shop not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function
  public.provision_shop(uuid, text, text),
  public.add_shop_member(uuid, uuid, text, text),
  public.set_shop_status(uuid, text)
from public, anon, authenticated;
grant execute on function
  public.provision_shop(uuid, text, text),
  public.add_shop_member(uuid, uuid, text, text),
  public.set_shop_status(uuid, text)
to service_role;
