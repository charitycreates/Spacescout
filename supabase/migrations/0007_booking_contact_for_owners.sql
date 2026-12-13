-- Owners and admins may see a customer's name and phone for a booking on their own space.
-- Profiles stay private otherwise.
create or replace function public.booking_contact(p_booking uuid)
returns table(full_name text, phone text)
language sql stable security definer set search_path = public
as $$
  select p.full_name, p.phone
  from bookings b join profiles p on p.id = b.customer_id
  where b.id = p_booking and (is_owner_of(b.space_id) or is_admin());
$$;
revoke all on function public.booking_contact(uuid) from public, anon;
grant execute on function public.booking_contact(uuid) to authenticated;
