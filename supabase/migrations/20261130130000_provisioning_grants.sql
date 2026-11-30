-- The provisioning functions run with the caller's rights (service_role).
-- Hosted Supabase projects do not grant service_role new tables by default,
-- while the local stack grants it everything, so the grants are explicit:
-- exactly what provisioning needs, the same locally and hosted.
-- `insert ... returning id` and the `where id =` in set_shop_status need select.

revoke all on public.tenants, public.profiles, public.memberships from service_role;
grant select, insert on public.tenants, public.profiles, public.memberships to service_role;
grant update (status) on public.tenants to service_role;
