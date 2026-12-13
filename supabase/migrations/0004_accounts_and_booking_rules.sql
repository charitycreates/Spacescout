alter table spaces add column if not exists amenities text[] not null default '{}';
alter table spaces add column if not exists image_colors text[] not null default array['#64748B','#A78BCA'];

create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare r user_role;
begin
  r := case when new.raw_user_meta_data->>'role' = 'owner' then 'owner'::user_role else 'customer'::user_role end;
  insert into profiles (id, role, full_name, phone)
  values (new.id, r, coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), 'Customer'), nullif(new.raw_user_meta_data->>'phone', ''));
  if r = 'owner' then
    insert into owners (id, business_name, location)
    values (new.id, coalesce(nullif(new.raw_user_meta_data->>'business_name', ''), 'My business'), coalesce(nullif(new.raw_user_meta_data->>'location', ''), 'Kampala'));
  end if;
  return new;
end $$;
revoke execute on function handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create or replace function guard_owner_row() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() and new.verification is distinct from old.verification then
    raise exception 'Only admins can change verification';
  end if;
  return new;
end $$;
revoke execute on function guard_owner_row() from public, anon, authenticated;
drop trigger if exists owners_guard on owners;
create trigger owners_guard before update on owners for each row execute function guard_owner_row();

create or replace function guard_space_row() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if not is_admin() then new.status := 'pending_review'; new.featured := false; end if;
  elsif not is_admin() then
    if new.status is distinct from old.status then raise exception 'Only admins can change listing status'; end if;
    if new.featured is distinct from old.featured then raise exception 'Only admins can feature listings'; end if;
  end if;
  return new;
end $$;
revoke execute on function guard_space_row() from public, anon, authenticated;
drop trigger if exists spaces_guard on spaces;
create trigger spaces_guard before insert or update on spaces for each row execute function guard_space_row();

drop policy if exists spaces_owner_write on spaces;
create policy spaces_owner_insert on spaces for insert with check (owner_id = auth.uid() or is_admin());
create policy spaces_owner_update on spaces for update using (owner_id = auth.uid() or is_admin()) with check (owner_id = auth.uid() or is_admin());

create or replace function guard_booking_row() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if is_admin() then return new; end if;
  if new.gross_amount is distinct from old.gross_amount or new.during is distinct from old.during
     or new.space_id is distinct from old.space_id or new.customer_id is distinct from old.customer_id
     or new.guests is distinct from old.guests or new.commission_amount is distinct from old.commission_amount
     or new.owner_proceeds is distinct from old.owner_proceeds or new.commission_percent is distinct from old.commission_percent then
    raise exception 'Booking details cannot be changed';
  end if;
  if new.payment_status is distinct from old.payment_status then raise exception 'Only admins can change payment status'; end if;
  if new.status is distinct from old.status and new.status not in ('cancelled', 'rejected', 'awaiting_payment') then
    raise exception 'That status change is not allowed';
  end if;
  return new;
end $$;
revoke execute on function guard_booking_row() from public, anon, authenticated;
drop trigger if exists bookings_guard on bookings;
create trigger bookings_guard before update on bookings for each row execute function guard_booking_row();

drop function if exists public.request_booking(uuid, timestamptz, timestamptz, int, numeric);
create or replace function public.request_booking(p_space uuid, p_start timestamptz, p_unit text, p_guests int)
returns bookings language plpgsql security definer set search_path = public as $$
declare
  s spaces;
  b bookings;
  hrs int;
  price numeric;
  comm numeric;
  pct numeric;
  p_end timestamptz;
  local_start timestamp;
  local_end timestamp;
  dow int;
begin
  if auth.uid() is null then raise exception 'Sign in to book'; end if;
  update bookings set status = 'cancelled' where status = 'awaiting_payment' and payment_status = 'unpaid' and hold_until < now();
  select * into s from spaces where id = p_space and status = 'approved';
  if not found then raise exception 'This space is not available'; end if;
  if p_guests < 1 or p_guests > s.capacity then raise exception 'Guest count must be between 1 and %', s.capacity; end if;
  hrs := case p_unit when 'hourly' then 1 when 'half_day' then 4 when 'full_day' then 8 else null end;
  if hrs is null then raise exception 'Unknown booking duration'; end if;
  price := case p_unit when 'hourly' then s.hourly_price when 'half_day' then s.half_day_price else s.full_day_price end;
  if price is null then raise exception 'This duration is not offered for this space'; end if;
  if p_start < now() then raise exception 'Choose a time in the future'; end if;
  p_end := p_start + make_interval(hours => hrs);
  local_start := p_start at time zone 'Africa/Kampala';
  local_end := p_end at time zone 'Africa/Kampala';
  dow := extract(dow from local_start)::int;
  if exists (select 1 from availability_rules r where r.space_id = p_space)
     and not exists (select 1 from availability_rules r where r.space_id = p_space and r.weekday = dow
                     and r.opens_at <= local_start::time and r.closes_at >= local_end::time) then
    raise exception 'Outside opening hours';
  end if;
  if exists (select 1 from availability_blocks ab where ab.space_id = p_space and ab.during && tstzrange(p_start, p_end, '[)')) then
    raise exception 'This time is blocked by the owner';
  end if;
  if exists (select 1 from bookings x where x.space_id = p_space and x.status = 'pending' and x.hold_until > now() and x.during && tstzrange(p_start, p_end, '[)')) then
    raise exception 'Another request is holding this time';
  end if;
  select value into pct from platform_settings where key = 'commission_percent';
  comm := round(price * pct / 100);
  insert into bookings (reference, space_id, customer_id, during, guests, status, hold_until,
    gross_amount, commission_percent, commission_amount, owner_proceeds)
  values (
    'SS-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6)), p_space, auth.uid(),
    tstzrange(p_start, p_end, '[)'), p_guests,
    case when s.approval = 'instant' then 'awaiting_payment'::booking_status else 'pending'::booking_status end,
    now() + case when s.approval = 'instant' then interval '30 minutes' else interval '48 hours' end,
    price, pct, comm, price - comm
  ) returning * into b;
  return b;
end $$;
revoke execute on function public.request_booking(uuid, timestamptz, text, int) from public, anon;
grant execute on function public.request_booking(uuid, timestamptz, text, int) to authenticated;

create or replace function public.space_busy(p_space uuid, p_from timestamptz, p_to timestamptz)
returns table(starts_at timestamptz, ends_at timestamptz) language sql stable security definer set search_path = public as $$
  select lower(x.during), upper(x.during) from bookings x
  where x.space_id = p_space
    and (x.status in ('awaiting_payment', 'confirmed', 'completed') or (x.status = 'pending' and x.hold_until > now()))
    and x.during && tstzrange(p_from, p_to, '[)');
$$;
grant execute on function public.space_busy(uuid, timestamptz, timestamptz) to anon, authenticated;
