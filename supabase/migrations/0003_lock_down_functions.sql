create schema if not exists extensions;
alter extension btree_gist set schema extensions;

revoke execute on function public.is_admin() from anon, public;
revoke execute on function public.is_owner_of(uuid) from anon, public;
revoke execute on function public.request_booking(uuid, timestamptz, timestamptz, int, numeric) from anon, public;
revoke execute on function public.confirm_payment(uuid, text) from anon, public;

grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_owner_of(uuid) to authenticated;
grant execute on function public.request_booking(uuid, timestamptz, timestamptz, int, numeric) to authenticated;
grant execute on function public.confirm_payment(uuid, text) to authenticated;
