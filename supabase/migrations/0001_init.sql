-- SpaceScout database, first migration
create extension if not exists btree_gist;

create type user_role as enum ('customer', 'owner', 'admin');
create type owner_verification as enum ('unverified', 'pending_verification', 'verified', 'rejected', 'suspended');
create type listing_status as enum ('draft', 'pending_review', 'approved', 'rejected', 'paused', 'suspended');
create type booking_approval as enum ('instant', 'approval');
create type booking_status as enum ('pending', 'awaiting_payment', 'confirmed', 'completed', 'cancelled', 'rejected', 'refunded');
create type payment_status as enum ('unpaid', 'confirmed', 'refunded');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role user_role not null default 'customer',
  full_name text not null,
  phone text,
  created_at timestamptz not null default now()
);

create table owners (
  id uuid primary key references profiles(id) on delete cascade,
  business_name text not null,
  location text not null,
  verification owner_verification not null default 'pending_verification',
  created_at timestamptz not null default now()
);

create table categories (
  id text primary key,
  name text not null,
  description text,
  sort_order int not null default 0,
  active boolean not null default true
);

create table spaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references owners(id) on delete cascade,
  category_id text not null references categories(id),
  name text not null,
  description text not null,
  location text not null,
  capacity int not null check (capacity > 0),
  approval booking_approval not null default 'approval',
  hourly_price numeric(12,0) check (hourly_price >= 0),
  half_day_price numeric(12,0) check (half_day_price >= 0),
  full_day_price numeric(12,0) check (full_day_price >= 0),
  currency text not null default 'UGX',
  rules text,
  cancellation_policy text,
  status listing_status not null default 'pending_review',
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  check (coalesce(hourly_price, half_day_price, full_day_price) is not null)
);

create table availability_rules (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references spaces(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  opens_at time not null,
  closes_at time not null,
  check (closes_at > opens_at)
);

create table availability_blocks (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references spaces(id) on delete cascade,
  during tstzrange not null,
  reason text,
  exclude using gist (space_id with =, during with &&)
);

create table bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  space_id uuid not null references spaces(id),
  customer_id uuid not null references profiles(id),
  during tstzrange not null,
  guests int not null check (guests > 0),
  status booking_status not null default 'pending',
  hold_until timestamptz,
  currency text not null default 'UGX',
  gross_amount numeric(12,0) not null check (gross_amount >= 0),
  commission_percent numeric(5,2) not null,
  commission_amount numeric(12,0) not null,
  owner_proceeds numeric(12,0) not null,
  payment_status payment_status not null default 'unpaid',
  created_at timestamptz not null default now(),
  check (commission_amount + owner_proceeds = gross_amount),
  exclude using gist (space_id with =, during with &&) where (status in ('awaiting_payment', 'confirmed', 'completed'))
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references bookings(id),
  method text not null default 'manual',
  amount numeric(12,0) not null,
  currency text not null default 'UGX',
  transaction_reference text,
  confirmed_by uuid references profiles(id),
  confirmed_at timestamptz not null default now()
);

create table platform_settings (
  key text primary key,
  value numeric not null,
  updated_at timestamptz not null default now()
);
insert into platform_settings (key, value) values ('commission_percent', 10);

create table audit_log (
  id bigserial primary key,
  actor_id uuid references profiles(id),
  action text not null,
  target text,
  created_at timestamptz not null default now()
);

create index on spaces (status, category_id);
create index on bookings (customer_id);
create index on bookings (space_id, status);

create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function is_owner_of(space uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from spaces s where s.id = space and s.owner_id = auth.uid());
$$;

-- Server-side booking request: validates, applies the hold, and computes the commission.
create or replace function request_booking(
  p_space uuid, p_start timestamptz, p_end timestamptz, p_guests int, p_gross numeric
) returns bookings language plpgsql security definer set search_path = public as $$
declare
  s spaces;
  pct numeric;
  comm numeric;
  b bookings;
begin
  if auth.uid() is null then raise exception 'Sign in to book'; end if;
  select * into s from spaces where id = p_space and status = 'approved';
  if not found then raise exception 'This space is not available'; end if;
  if p_guests < 1 or p_guests > s.capacity then raise exception 'Guest count must be between 1 and %', s.capacity; end if;
  if p_end <= p_start then raise exception 'End time must be after start time'; end if;
  select value into pct from platform_settings where key = 'commission_percent';
  comm := round(p_gross * pct / 100);
  insert into bookings (reference, space_id, customer_id, during, guests, status, hold_until,
    gross_amount, commission_percent, commission_amount, owner_proceeds)
  values (
    'SS-' || upper(substr(md5(random()::text), 1, 6)), p_space, auth.uid(), tstzrange(p_start, p_end, '[)'), p_guests,
    case when s.approval = 'instant' then 'awaiting_payment' else 'pending' end,
    now() + case when s.approval = 'instant' then interval '30 minutes' else interval '48 hours' end,
    p_gross, pct, comm, p_gross - comm
  ) returning * into b;
  return b;
end $$;

-- Admin only: record a received payment. The amount and commission are taken from the booking, never from the caller.
create or replace function confirm_payment(p_booking uuid, p_reference text) returns bookings language plpgsql security definer set search_path = public as $$
declare b bookings;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  select * into b from bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found'; end if;
  if b.payment_status = 'confirmed' then raise exception 'Payment already confirmed'; end if;
  if b.status not in ('awaiting_payment', 'pending') then raise exception 'Booking cannot be paid in status %', b.status; end if;
  insert into payments (booking_id, amount, currency, transaction_reference, confirmed_by)
  values (b.id, b.gross_amount, b.currency, p_reference, auth.uid());
  update bookings set payment_status = 'confirmed', status = 'confirmed' where id = b.id returning * into b;
  insert into audit_log (actor_id, action, target) values (auth.uid(), 'confirm_payment', b.reference);
  return b;
end $$;

-- Row level security
alter table profiles enable row level security;
alter table owners enable row level security;
alter table categories enable row level security;
alter table spaces enable row level security;
alter table availability_rules enable row level security;
alter table availability_blocks enable row level security;
alter table bookings enable row level security;
alter table payments enable row level security;
alter table platform_settings enable row level security;
alter table audit_log enable row level security;

create policy profiles_self on profiles for select using (id = auth.uid() or is_admin());
create policy profiles_update_self on profiles for update using (id = auth.uid()) with check (id = auth.uid() and role = (select role from profiles where id = auth.uid()));
create policy owners_read on owners for select using (id = auth.uid() or is_admin() or verification = 'verified');
create policy owners_self on owners for all using (id = auth.uid() or is_admin()) with check (id = auth.uid() or is_admin());
create policy categories_read on categories for select using (active or is_admin());
create policy categories_admin on categories for all using (is_admin()) with check (is_admin());
create policy spaces_read on spaces for select using (status = 'approved' or owner_id = auth.uid() or is_admin());
create policy spaces_owner_write on spaces for all using (owner_id = auth.uid() and exists (select 1 from owners o where o.id = auth.uid() and o.verification = 'verified') or is_admin())
  with check (owner_id = auth.uid() or is_admin());
create policy rules_read on availability_rules for select using (true);
create policy rules_owner on availability_rules for all using (is_owner_of(space_id) or is_admin()) with check (is_owner_of(space_id) or is_admin());
create policy blocks_read on availability_blocks for select using (true);
create policy blocks_owner on availability_blocks for all using (is_owner_of(space_id) or is_admin()) with check (is_owner_of(space_id) or is_admin());
create policy bookings_read on bookings for select using (customer_id = auth.uid() or is_owner_of(space_id) or is_admin());
create policy bookings_cancel_own on bookings for update using (customer_id = auth.uid() and status in ('pending', 'awaiting_payment', 'confirmed'))
  with check (customer_id = auth.uid() and status = 'cancelled');
create policy bookings_owner_decide on bookings for update using (is_owner_of(space_id) or is_admin()) with check (is_owner_of(space_id) or is_admin());
create policy payments_read on payments for select using (is_admin() or exists (select 1 from bookings b where b.id = booking_id and (b.customer_id = auth.uid() or is_owner_of(b.space_id))));
create policy settings_read on platform_settings for select using (true);
create policy settings_admin on platform_settings for update using (is_admin()) with check (is_admin());
create policy audit_admin on audit_log for select using (is_admin());

-- Customers and owners never write bookings or payments directly; they use request_booking() and confirm_payment().
revoke insert on bookings from authenticated, anon;
revoke insert, update, delete on payments from authenticated, anon;
