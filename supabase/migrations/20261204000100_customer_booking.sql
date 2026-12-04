-- ============================================================================
-- Cleanify customer booking app (v1)
-- ============================================================================
-- Customers book single-area services in the app at /book. A booking writes a
-- normal job (source = 'app', status DRAFT until the office assigns a crew),
-- so the office and supervisors work it exactly like a job typed in by hand.
--
-- Additive only: this database also serves the live operations app.
--
--   units / unit_services / unit_capacity   which crew unit does which service,
--                                           and how many jobs fit in each slot
--   app_services                            prices and what the app lists
--                                           (office-editable, no deploy)
--   customers / customer_addresses          customer accounts (phone + OTP)
--   bookings / booking_payments             a booking and its online payment
--   offers                                  offer codes and referral rewards
--   customer_otps                           one-time codes (server only)
-- ============================================================================
set search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- Units: Unit 1 does tanks; Unit 2 does the new services plus extra tanks.
-- ---------------------------------------------------------------------------
create table public.units (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,
  name          text not null,
  -- jobs that fit in one slot on a normal day; per-day overrides below
  slot_capacity int not null default 1 check (slot_capacity between 0 and 50),
  is_active     boolean not null default true,
  sort_order    int not null default 0,
  created_at    timestamptz not null default now()
);

create table public.unit_services (
  unit_id     uuid not null references public.units(id) on delete cascade,
  service_key text not null references public.services(key),
  -- lower is tried first: tanks go to Unit 1, then overflow to Unit 2
  priority    int not null default 1,
  primary key (unit_id, service_key)
);

create table public.unit_capacity (
  unit_id    uuid not null references public.units(id) on delete cascade,
  day        date not null,
  slot_key   text not null,
  capacity   int not null check (capacity between 0 and 50),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  primary key (unit_id, day, slot_key)
);

alter table public.profiles add column if not exists unit_id uuid references public.units(id);

alter table public.jobs
  add column if not exists unit_id uuid references public.units(id),
  add column if not exists source  text not null default 'office' check (source in ('office', 'app'));

create index if not exists jobs_unit_day_idx on public.jobs (unit_id, service_date) where unit_id is not null;

-- An office job counts against the unit of the supervisor it is given to.
create or replace function public.jobs_set_unit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.unit_id is null and new.assigned_supervisor_id is not null then
    select unit_id into new.unit_id from public.profiles where id = new.assigned_supervisor_id;
  end if;
  return new;
end;
$fn$;

create trigger jobs_set_unit
  before insert or update of assigned_supervisor_id on public.jobs
  for each row execute function public.jobs_set_unit();

-- ---------------------------------------------------------------------------
-- Four services that did not exist in operations yet. Every service has line
-- items so the supervisor's before/after photos have something to hang off.
-- ---------------------------------------------------------------------------
do $seed$
declare
  v_svc uuid;
  v_sch uuid;
begin
  -- sofa shampoo -----------------------------------------------------------
  insert into public.services (key, name, description, icon, has_line_items,
    line_item_singular, line_item_plural, default_duration_min, default_policy_key, sort_order)
  values ('sofa_shampoo', 'Sofa Shampoo', 'Shampoo and extraction clean of fabric sofas.',
    'sofa', true, 'Sofa', 'Sofas', 90, 'once_per_day_base', 6)
  on conflict (key) do nothing returning id into v_svc;
  if v_svc is not null then
    insert into public.service_field_schemas (service_id, scope, version, status, published_at)
    values (v_svc, 'job', 1, 'published', now()) returning id into v_sch;
    insert into public.service_fields (schema_id, key, label, field_type, is_required, is_reportable, sort_order, config) values
      (v_sch, 'seats', 'Number of seats', 'integer', false, true, 1, '{"min": 1, "max": 100}'),
      (v_sch, 'extra_notes', 'Extra notes', 'textarea', false, false, 2, '{"maxLength": 1000}');
    insert into public.service_field_schemas (service_id, scope, version, status, published_at)
    values (v_svc, 'line_item', 1, 'published', now()) returning id into v_sch;
    insert into public.service_fields (schema_id, key, label, field_type, is_required, sort_order, config) values
      (v_sch, 'notes', 'Notes for this sofa', 'textarea', false, 1, '{"maxLength": 300}');
  end if;

  -- carpet shampoo ---------------------------------------------------------
  v_svc := null;
  insert into public.services (key, name, description, icon, has_line_items,
    line_item_singular, line_item_plural, default_duration_min, default_policy_key, sort_order)
  values ('carpet_shampoo', 'Carpet Shampoo', 'Shampoo and extraction clean of carpets and rugs.',
    'carpet', true, 'Carpet', 'Carpets', 90, 'once_per_day_base', 7)
  on conflict (key) do nothing returning id into v_svc;
  if v_svc is not null then
    insert into public.service_field_schemas (service_id, scope, version, status, published_at)
    values (v_svc, 'job', 1, 'published', now()) returning id into v_sch;
    insert into public.service_fields (schema_id, key, label, field_type, is_required, is_reportable, sort_order, config) values
      (v_sch, 'area_sqft', 'Approximate area', 'integer', false, true, 1, '{"min": 1, "max": 100000, "unit": "sq ft"}'),
      (v_sch, 'extra_notes', 'Extra notes', 'textarea', false, false, 2, '{"maxLength": 1000}');
    insert into public.service_field_schemas (service_id, scope, version, status, published_at)
    values (v_svc, 'line_item', 1, 'published', now()) returning id into v_sch;
    insert into public.service_fields (schema_id, key, label, field_type, is_required, sort_order, config) values
      (v_sch, 'notes', 'Notes for this carpet', 'textarea', false, 1, '{"maxLength": 300}');
  end if;

  -- kitchen ----------------------------------------------------------------
  v_svc := null;
  insert into public.services (key, name, description, icon, has_line_items,
    line_item_singular, line_item_plural, default_duration_min, default_policy_key, sort_order)
  values ('kitchen_cleaning', 'Kitchen Cleaning', 'Deep clean of a kitchen: counters, tiles, sink, cabinets outside, chimney outside.',
    'kitchen', true, 'Kitchen', 'Kitchens', 180, 'once_per_day_base', 8)
  on conflict (key) do nothing returning id into v_svc;
  if v_svc is not null then
    insert into public.service_field_schemas (service_id, scope, version, status, published_at)
    values (v_svc, 'job', 1, 'published', now()) returning id into v_sch;
    insert into public.service_fields (schema_id, key, label, field_type, is_required, sort_order, config) values
      (v_sch, 'water_source_available', 'Water supply available on site?', 'boolean', false, 1, '{"default": true}'),
      (v_sch, 'extra_notes', 'Extra notes', 'textarea', false, 2, '{"maxLength": 1000}');
    insert into public.service_field_schemas (service_id, scope, version, status, published_at)
    values (v_svc, 'line_item', 1, 'published', now()) returning id into v_sch;
    insert into public.service_fields (schema_id, key, label, field_type, is_required, sort_order, config) values
      (v_sch, 'notes', 'Notes for this kitchen', 'textarea', false, 1, '{"maxLength": 300}');
  end if;

  -- fans and lights --------------------------------------------------------
  v_svc := null;
  insert into public.services (key, name, description, icon, has_line_items,
    line_item_singular, line_item_plural, default_duration_min, default_policy_key, sort_order)
  values ('fan_light_cleaning', 'Fan and Light Cleaning', 'Ceiling fans and light fittings cleaned.',
    'fan', true, 'Room', 'Rooms', 60, 'once_per_day_base', 9)
  on conflict (key) do nothing returning id into v_svc;
  if v_svc is not null then
    insert into public.service_field_schemas (service_id, scope, version, status, published_at)
    values (v_svc, 'job', 1, 'published', now()) returning id into v_sch;
    insert into public.service_fields (schema_id, key, label, field_type, is_required, is_reportable, sort_order, config) values
      (v_sch, 'fans', 'Fans', 'integer', false, true, 1, '{"min": 0, "max": 200}'),
      (v_sch, 'lights', 'Lights', 'integer', false, true, 2, '{"min": 0, "max": 500}'),
      (v_sch, 'extra_notes', 'Extra notes', 'textarea', false, false, 3, '{"maxLength": 1000}');
    insert into public.service_field_schemas (service_id, scope, version, status, published_at)
    values (v_svc, 'line_item', 1, 'published', now()) returning id into v_sch;
    insert into public.service_fields (schema_id, key, label, field_type, is_required, sort_order, config) values
      (v_sch, 'notes', 'Notes', 'textarea', false, 1, '{"maxLength": 300}');
  end if;
end
$seed$;

-- ---------------------------------------------------------------------------
-- app_services: what the app lists and what it charges. The office edits it.
--
-- pricing = { "min_charge": 0,
--             "items": [ { "key": "seats", "label": "Seats", "unit": "seat",
--                          "price": 349, "min": 3, "max": 15, "step": 1,
--                          "default": 3, "per_litres": null } ] }
-- Tanks: each tank is priced `price` per started `per_litres` litres.
-- ---------------------------------------------------------------------------
create table public.app_services (
  service_key   text primary key references public.services(key),
  title         text not null,
  tagline       text not null default '',
  includes      text not null default '',
  sort_order    int not null default 0,
  is_listed     boolean not null default true,
  bookable_from date,
  duration_min  int not null default 60 check (duration_min > 0),
  pricing       jsonb not null,
  updated_by    uuid references public.profiles(id),
  updated_at    timestamptz not null default now(),
  constraint pricing_has_items check (jsonb_typeof(pricing -> 'items') = 'array'
                                      and jsonb_array_length(pricing -> 'items') > 0)
);

insert into public.app_services (service_key, title, tagline, includes, sort_order, bookable_from, duration_min, pricing) values
('water_tank_cleaning', 'Water tank', '₹799 per tank up to 1,000 L',
 'Drain, scrub walls and floor, sludge removal, disinfect, rinse.', 1, null, 90,
 '{"min_charge": 0, "items": [{"key": "tanks", "label": "Tanks", "unit": "tank", "price": 799, "min": 1, "max": 6, "step": 1, "default": 1, "per_litres": 1000}]}'),
('sofa_shampoo', 'Sofa shampoo', '₹349 per seat, minimum 3 seats',
 'Dry vacuum, shampoo, extraction of dirty water. Fabric sofas.', 2, '2026-12-15', 90,
 '{"min_charge": 0, "items": [{"key": "seats", "label": "Seats", "unit": "seat", "price": 349, "min": 3, "max": 15, "step": 1, "default": 3}]}'),
('carpet_shampoo', 'Carpet shampoo', '₹15 per sq ft, minimum ₹699',
 'Dry vacuum, shampoo, extraction. Carpets and rugs at your home.', 3, '2026-12-15', 90,
 '{"min_charge": 699, "items": [{"key": "sqft", "label": "Area", "unit": "sq ft", "price": 15, "min": 10, "max": 2000, "step": 10, "default": 50}]}'),
('interlock_cleaning', 'Interlock', '₹8 per sq ft, minimum ₹1,499',
 'Pressure wash of interlock paving, driveways and courtyards.', 4, '2026-12-15', 120,
 '{"min_charge": 1499, "items": [{"key": "sqft", "label": "Area", "unit": "sq ft", "price": 8, "min": 50, "max": 10000, "step": 50, "default": 200}]}'),
('solar_panel_cleaning', 'Solar panels', '₹50 per panel, minimum ₹499',
 'Soft-brush wash with clean water. No harsh chemicals on the glass.', 5, '2026-12-15', 60,
 '{"min_charge": 499, "items": [{"key": "panels", "label": "Panels", "unit": "panel", "price": 50, "min": 1, "max": 200, "step": 1, "default": 10}]}'),
('kitchen_cleaning', 'Kitchen', '₹1,499 per kitchen',
 'Counters, wall tiles, sink, stove top, cabinet fronts, chimney outside.', 6, '2026-12-15', 180,
 '{"min_charge": 0, "items": [{"key": "kitchens", "label": "Kitchen", "unit": "kitchen", "price": 1499, "min": 1, "max": 1, "step": 1, "default": 1}]}'),
('fan_light_cleaning', 'Fans and lights', '₹99 per fan, ₹49 per light, minimum ₹399',
 'Ceiling fan blades and body, light fittings and covers.', 7, '2026-12-15', 60,
 '{"min_charge": 399, "items": [{"key": "fans", "label": "Fans", "unit": "fan", "price": 99, "min": 0, "max": 20, "step": 1, "default": 2}, {"key": "lights", "label": "Lights", "unit": "light", "price": 49, "min": 0, "max": 40, "step": 1, "default": 4}]}'),
('bathroom_cleaning', 'Bathroom', '₹599 per bathroom',
 'Tiles, fittings, toilet, wash basin, floor and drain.', 8, '2026-12-15', 60,
 '{"min_charge": 0, "items": [{"key": "bathrooms", "label": "Bathrooms", "unit": "bathroom", "price": 599, "min": 1, "max": 6, "step": 1, "default": 1}]}');

insert into public.units (code, name, slot_capacity, sort_order) values
  ('U1', 'Unit 1 · Tanks', 1, 1),
  ('U2', 'Unit 2 · Home services', 1, 2);

insert into public.unit_services (unit_id, service_key, priority)
select u.id, s.service_key, case when u.code = 'U1' then 1 else 2 end
  from public.units u, public.app_services s
 where (u.code = 'U1' and s.service_key = 'water_tank_cleaning') or u.code = 'U2';

insert into public.app_settings (key, value, description) values
  ('booking.slots', '[{"key":"08","label":"8 – 10 am","start":"08:00","end":"10:00"},
                      {"key":"10","label":"10 am – 12 pm","start":"10:00","end":"12:00"},
                      {"key":"12","label":"12 – 2 pm","start":"12:00","end":"14:00"},
                      {"key":"14","label":"2 – 4 pm","start":"14:00","end":"16:00"},
                      {"key":"16","label":"4 – 6 pm","start":"16:00","end":"18:00"}]',
   'Booking slots shown in the customer app (IST).'),
  ('booking.min_lead_minutes', '180', 'A slot can be booked only this many minutes before it starts.'),
  ('booking.days_ahead', '14', 'How many days ahead customers can book.'),
  ('booking.owner_sales_rep_id', 'null', 'Office person app bookings are filed under (their phone is the job''s office contact). Empty: first active calling staff.'),
  ('booking.google_review_url', '""', 'Google review link shown after a customer rates a job.'),
  ('booking.support_phone', '""', 'Phone number customers can call from the app.'),
  ('booking.referral', '{"enabled": true, "friend_discount": 100, "reward_amount": 100, "reward_valid_days": 90}',
   'Referral: the new customer gets friend_discount off their first booking; the referrer gets a reward code for reward_amount when that job is done.'),
  ('booking.service_area', '{"lat": 17.385, "lng": 78.4867, "radius_km": 45}', 'Bookings are taken only within this distance of the city centre.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------------
create or replace function public.new_referral_code()
returns text
language plpgsql volatile
set search_path = ''
as $fn$
declare
  v_alpha text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code  text;
begin
  loop
    v_code := 'CL';
    for i in 1..6 loop
      v_code := v_code || substr(v_alpha, 1 + floor(random() * length(v_alpha))::int, 1);
    end loop;
    exit when not exists (select 1 from public.customers where referral_code = v_code)
          and not exists (select 1 from public.offers where code = v_code);
  end loop;
  return v_code;
end;
$fn$;

create table public.customers (
  id            uuid primary key references auth.users(id) on delete cascade,
  phone         text not null unique check (phone ~ '^\+91[6-9][0-9]{9}$'),
  name          text,
  referral_code text unique,
  referred_by   uuid references public.customers(id),
  client_id     uuid references public.clients(id),
  created_at    timestamptz not null default now()
);

create table public.customer_addresses (
  id           uuid primary key default gen_random_uuid(),
  customer_id  uuid not null references public.customers(id) on delete cascade,
  label        text not null default 'Home' check (length(label) between 1 and 30),
  address_line text not null check (length(address_line) between 5 and 300),
  landmark     text check (landmark is null or length(landmark) <= 120),
  lat          double precision not null check (lat between -90 and 90),
  lng          double precision not null check (lng between -180 and 180),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);
create index customer_addresses_customer_idx on public.customer_addresses (customer_id);

create table public.offers (
  code              text primary key check (code ~ '^[A-Z0-9-]{3,20}$'),
  description       text not null default '',
  kind              text not null check (kind in ('percent', 'flat')),
  value             numeric(10,2) not null check (value > 0),
  max_discount      numeric(10,2),
  min_order         numeric(10,2) not null default 0,
  service_keys      text[],
  valid_from        date,
  valid_to          date,
  max_uses          int,
  per_customer      int not null default 1,
  first_booking_only boolean not null default false,
  -- set on referral reward codes: only this customer may use it
  owner_customer_id uuid references public.customers(id) on delete cascade,
  is_active         boolean not null default true,
  created_by        uuid references public.profiles(id),
  created_at        timestamptz not null default now(),
  constraint percent_max check (kind <> 'percent' or value <= 100)
);

create sequence public.booking_number_seq;

create table public.bookings (
  id             uuid primary key default gen_random_uuid(),
  booking_number text not null unique
                   default 'CB-' || lpad(nextval('public.booking_number_seq')::text, 6, '0'),
  customer_id    uuid not null references public.customers(id),
  job_id         uuid not null unique references public.jobs(id),
  service_key    text not null references public.services(key),
  answers        jsonb not null default '{}'::jsonb,
  lines          jsonb not null default '[]'::jsonb,
  slot_date      date not null,
  slot_key       text not null,
  unit_id        uuid references public.units(id),
  address        jsonb not null,
  subtotal       numeric(10,2) not null,
  discount       numeric(10,2) not null default 0,
  total          numeric(10,2) not null check (total >= 0),
  code_used      text,
  code_kind      text check (code_kind in ('offer', 'referral')),
  pay_mode       text not null check (pay_mode in ('online', 'after')),
  pay_status     text not null default 'unpaid' check (pay_status in ('unpaid', 'paid', 'refunded')),
  paid_at        timestamptz,
  rating         int check (rating between 1 and 5),
  rating_comment text check (rating_comment is null or length(rating_comment) <= 1000),
  rated_at       timestamptz,
  created_at     timestamptz not null default now()
);
create index bookings_customer_idx on public.bookings (customer_id, created_at desc);
create index bookings_code_idx on public.bookings (code_used) where code_used is not null;

create table public.booking_payments (
  id                 uuid primary key default gen_random_uuid(),
  booking_id         uuid not null references public.bookings(id),
  gateway            text not null,
  gateway_order_id   text not null,
  gateway_payment_id text,
  amount             numeric(10,2) not null,
  status             text not null default 'created' check (status in ('created', 'paid', 'failed')),
  created_at         timestamptz not null default now(),
  paid_at            timestamptz,
  unique (gateway, gateway_order_id)
);

alter table public.customers alter column referral_code set default public.new_referral_code();

create table public.customer_otps (
  id          uuid primary key default gen_random_uuid(),
  phone       text not null,
  code_hash   text not null,
  ip          text,
  attempts    int not null default 0,
  expires_at  timestamptz not null,
  consumed_at timestamptz,
  created_at  timestamptz not null default now()
);
create index customer_otps_phone_idx on public.customer_otps (phone, created_at desc);

-- payments made through the gateway carry their own proof
alter table public.payments drop constraint if exists payments_proof_kind_check;
alter table public.payments add constraint payments_proof_kind_check
  check (proof_kind in ('camera', 'screenshot', 'call', 'gateway'));

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.units              enable row level security;
alter table public.unit_services      enable row level security;
alter table public.unit_capacity      enable row level security;
alter table public.app_services       enable row level security;
alter table public.customers          enable row level security;
alter table public.customer_addresses enable row level security;
alter table public.offers             enable row level security;
alter table public.bookings           enable row level security;
alter table public.booking_payments   enable row level security;
alter table public.customer_otps      enable row level security;  -- server only: no policies

create policy units_read on public.units for select using (true);
create policy units_write on public.units for update to authenticated
  using (public.is_admin() or public.is_sales_rep()) with check (public.is_admin() or public.is_sales_rep());
create policy unit_services_read on public.unit_services for select using (true);
create policy unit_capacity_read on public.unit_capacity for select using (true);
create policy app_services_read on public.app_services for select using (true);

create policy customers_self on public.customers for select to authenticated
  using (id = (select auth.uid()) or public.is_admin() or public.is_sales_rep());

create policy addresses_own on public.customer_addresses for all to authenticated
  using (customer_id = (select auth.uid()))
  with check (customer_id = (select auth.uid()));

create policy offers_read on public.offers for select to authenticated
  using (public.is_admin() or public.is_sales_rep() or owner_customer_id = (select auth.uid()));

create policy bookings_read on public.bookings for select to authenticated
  using (customer_id = (select auth.uid()) or public.can_see_job(job_id));

create policy booking_payments_read on public.booking_payments for select to authenticated
  using (public.is_admin() or public.is_sales_rep()
         or exists (select 1 from public.bookings b where b.id = booking_id and b.customer_id = (select auth.uid())));

revoke all on public.customer_otps from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Pricing
-- ---------------------------------------------------------------------------
-- Checks an offer or referral code for this customer. Returns
-- {ok, kind, discount, message}.
create or replace function public.app_check_code(
  p_customer uuid, p_service_key text, p_charge numeric, p_code text
)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $fn$
declare
  v_code  text := upper(trim(coalesce(p_code, '')));
  v_offer public.offers;
  v_ref   public.customers;
  v_cfg   jsonb := public.get_setting('booking.referral', '{}'::jsonb);
  v_prior int;
  v_disc  numeric;
begin
  if v_code = '' then
    return jsonb_build_object('ok', false, 'discount', 0, 'message', null);
  end if;

  if p_customer is not null then
    select count(*) into v_prior from public.bookings b join public.jobs j on j.id = b.job_id
     where b.customer_id = p_customer and j.status <> 'CANCELLED';
  else
    v_prior := 0;
  end if;

  select * into v_ref from public.customers where referral_code = v_code;
  if found then
    if not coalesce((v_cfg ->> 'enabled')::boolean, false) then
      return jsonb_build_object('ok', false, 'discount', 0, 'message', 'Referral codes are paused right now');
    end if;
    if v_ref.id = p_customer then
      return jsonb_build_object('ok', false, 'discount', 0, 'message', 'That is your own referral code. Share it with friends.');
    end if;
    if v_prior > 0 then
      return jsonb_build_object('ok', false, 'discount', 0, 'message', 'Referral codes are for your first booking');
    end if;
    v_disc := least(coalesce((v_cfg ->> 'friend_discount')::numeric, 0), p_charge);
    return jsonb_build_object('ok', true, 'kind', 'referral', 'code', v_code, 'discount', v_disc,
      'message', format('Referral applied: ₹%s off', v_disc));
  end if;

  select * into v_offer from public.offers where code = v_code and is_active;
  if not found then
    return jsonb_build_object('ok', false, 'discount', 0, 'message', 'This code is not valid');
  end if;
  if v_offer.owner_customer_id is not null and v_offer.owner_customer_id is distinct from p_customer then
    return jsonb_build_object('ok', false, 'discount', 0, 'message', 'This code belongs to another account');
  end if;
  if v_offer.valid_from is not null and (now() at time zone 'Asia/Kolkata')::date < v_offer.valid_from then
    return jsonb_build_object('ok', false, 'discount', 0, 'message', 'This offer has not started yet');
  end if;
  if v_offer.valid_to is not null and (now() at time zone 'Asia/Kolkata')::date > v_offer.valid_to then
    return jsonb_build_object('ok', false, 'discount', 0, 'message', 'This offer has ended');
  end if;
  if v_offer.service_keys is not null and not (p_service_key = any (v_offer.service_keys)) then
    return jsonb_build_object('ok', false, 'discount', 0, 'message', 'This offer is not for this service');
  end if;
  if p_charge < v_offer.min_order then
    return jsonb_build_object('ok', false, 'discount', 0,
      'message', format('This offer needs an order of ₹%s or more', v_offer.min_order));
  end if;
  if v_offer.first_booking_only and v_prior > 0 then
    return jsonb_build_object('ok', false, 'discount', 0, 'message', 'This offer is for your first booking');
  end if;
  if v_offer.max_uses is not null and (
       select count(*) from public.bookings b join public.jobs j on j.id = b.job_id
        where b.code_used = v_code and j.status <> 'CANCELLED') >= v_offer.max_uses then
    return jsonb_build_object('ok', false, 'discount', 0, 'message', 'This offer has been fully used');
  end if;
  if p_customer is not null and (
       select count(*) from public.bookings b join public.jobs j on j.id = b.job_id
        where b.code_used = v_code and b.customer_id = p_customer and j.status <> 'CANCELLED') >= v_offer.per_customer then
    return jsonb_build_object('ok', false, 'discount', 0, 'message', 'You have already used this offer');
  end if;

  if v_offer.kind = 'percent' then
    v_disc := round(p_charge * v_offer.value / 100);
    if v_offer.max_discount is not null then v_disc := least(v_disc, v_offer.max_discount); end if;
  else
    v_disc := v_offer.value;
  end if;
  v_disc := least(v_disc, p_charge);
  return jsonb_build_object('ok', true, 'kind', 'offer', 'code', v_code, 'discount', v_disc,
    'message', coalesce(nullif(v_offer.description, ''), format('Offer applied: ₹%s off', v_disc)));
end;
$fn$;
revoke all on function public.app_check_code(uuid, text, numeric, text) from public, anon, authenticated;

-- The price, worked out on the server. answers:
--   { "qty": {"seats": 3}, "tanks": [{"capacity_litres": 1000, ...}], ... }
create or replace function public.app_quote(p_service_key text, p_answers jsonb, p_code text default null)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $fn$
declare
  v_svc    public.app_services;
  v_item   jsonb;
  v_qty    numeric;
  v_lines  jsonb := '[]'::jsonb;
  v_sub    numeric := 0;
  v_amt    numeric;
  v_tank   jsonb;
  v_charge numeric;
  v_code   jsonb;
  v_min    numeric;
begin
  select * into v_svc from public.app_services where service_key = p_service_key;
  if not found then
    raise exception 'Unknown service' using errcode = 'no_data_found';
  end if;

  for v_item in select * from jsonb_array_elements(v_svc.pricing -> 'items') loop
    if (v_item ->> 'per_litres') is not null then
      -- one entry per tank; each priced per started block of litres
      if jsonb_typeof(p_answers -> 'tanks') <> 'array' then
        raise exception 'Add at least one tank' using errcode = 'check_violation';
      end if;
      v_qty := jsonb_array_length(p_answers -> 'tanks');
      v_amt := 0;
      for v_tank in select * from jsonb_array_elements(p_answers -> 'tanks') loop
        if coalesce((v_tank ->> 'capacity_litres')::numeric, 0) < 100 then
          raise exception 'Choose the size of each tank' using errcode = 'check_violation';
        end if;
        v_amt := v_amt + (v_item ->> 'price')::numeric
                 * greatest(1, ceil((v_tank ->> 'capacity_litres')::numeric / (v_item ->> 'per_litres')::numeric));
      end loop;
    else
      v_qty := coalesce((p_answers -> 'qty' ->> (v_item ->> 'key'))::numeric, 0);
      v_amt := v_qty * (v_item ->> 'price')::numeric;
    end if;

    if v_qty <> trunc(v_qty) then
      raise exception '% must be a whole number', v_item ->> 'label' using errcode = 'check_violation';
    end if;
    if v_qty < coalesce((v_item ->> 'min')::numeric, 0) or v_qty > coalesce((v_item ->> 'max')::numeric, 1000000) then
      raise exception '% must be between % and %', v_item ->> 'label', v_item ->> 'min', v_item ->> 'max'
        using errcode = 'check_violation';
    end if;

    if v_qty > 0 then
      v_lines := v_lines || jsonb_build_object('key', v_item ->> 'key', 'label', v_item ->> 'label',
        'unit', v_item ->> 'unit', 'qty', v_qty, 'price', (v_item ->> 'price')::numeric, 'amount', v_amt);
    end if;
    v_sub := v_sub + v_amt;
  end loop;

  if v_sub <= 0 then
    raise exception 'Choose how many to clean' using errcode = 'check_violation';
  end if;

  v_min    := coalesce((v_svc.pricing ->> 'min_charge')::numeric, 0);
  v_charge := greatest(v_sub, v_min);
  v_code   := public.app_check_code(auth.uid(), p_service_key, v_charge, p_code);

  return jsonb_build_object(
    'lines', v_lines,
    'subtotal', v_sub,
    'min_charge', v_min,
    'charge', v_charge,
    'discount', coalesce((v_code ->> 'discount')::numeric, 0),
    'total', v_charge - coalesce((v_code ->> 'discount')::numeric, 0),
    'code', v_code);
end;
$fn$;
grant execute on function public.app_quote(text, jsonb, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Slots
-- ---------------------------------------------------------------------------
create or replace function public.slot_bounds(p_day date, p_slot_key text)
returns table (starts_at timestamptz, ends_at timestamptz, label text)
language sql stable
set search_path = ''
as $fn$
  select ((p_day + (s ->> 'start')::time) at time zone 'Asia/Kolkata'),
         ((p_day + (s ->> 'end')::time)   at time zone 'Asia/Kolkata'),
         s ->> 'label'
    from jsonb_array_elements(public.get_setting('booking.slots', '[]'::jsonb)) s
   where s ->> 'key' = p_slot_key
$fn$;

-- Capacity and jobs booked for one unit in one slot.
create or replace function public.unit_slot_load(p_unit uuid, p_day date, p_slot_key text)
returns table (capacity int, booked int)
language sql stable
security definer
set search_path = ''
as $fn$
  select coalesce((select c.capacity from public.unit_capacity c
                    where c.unit_id = p_unit and c.day = p_day and c.slot_key = p_slot_key),
                  (select u.slot_capacity from public.units u where u.id = p_unit and u.is_active), 0),
         (select count(*)::int from public.jobs j, public.slot_bounds(p_day, p_slot_key) b
           where j.unit_id = p_unit and j.service_date = p_day
             and j.status not in ('CANCELLED', 'NO_SHOW')
             and j.scheduled_start >= b.starts_at and j.scheduled_start < b.ends_at)
$fn$;
revoke all on function public.unit_slot_load(uuid, date, text) from public, anon;
grant execute on function public.unit_slot_load(uuid, date, text) to authenticated;

-- Free slots for a service, across every unit that does it.
create or replace function public.app_free_slots(p_service_key text, p_from date default null, p_days int default null)
returns table (day date, slot_key text, label text, starts_at timestamptz, free int)
language plpgsql stable
security definer
set search_path = ''
as $fn$
#variable_conflict use_column
declare
  v_svc   public.app_services;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_from  date;
  v_days  int := least(coalesce(p_days, public.setting_num('booking.days_ahead', 14)::int), 60);
  v_lead  interval := make_interval(mins => public.setting_num('booking.min_lead_minutes', 180)::int);
begin
  select * into v_svc from public.app_services where service_key = p_service_key and is_listed;
  if not found then return; end if;
  v_from := greatest(coalesce(p_from, v_today), v_today, coalesce(v_svc.bookable_from, v_today));

  return query
  with d as (
    select g::date as day from generate_series(v_from, v_today + v_days, interval '1 day') g
  ), s as (
    select x ->> 'key' as slot_key, x ->> 'label' as label,
           (x ->> 'start')::time as t, ord
      from jsonb_array_elements(public.get_setting('booking.slots', '[]'::jsonb)) with ordinality as e(x, ord)
  )
  select d.day, s.slot_key, s.label,
         ((d.day + s.t) at time zone 'Asia/Kolkata') as starts_at,
         (select coalesce(sum(greatest(l.capacity - l.booked, 0)), 0)::int
            from public.unit_services us
            join public.units u on u.id = us.unit_id and u.is_active
            cross join lateral public.unit_slot_load(us.unit_id, d.day, s.slot_key) l
           where us.service_key = p_service_key) as free
    from d cross join s
   where ((d.day + s.t) at time zone 'Asia/Kolkata') >= now() + v_lead
   order by d.day, s.ord;
end;
$fn$;
grant execute on function public.app_free_slots(text, date, int) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Customer profile
-- ---------------------------------------------------------------------------
create or replace function public.app_save_profile(p_name text)
returns public.customers
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_c public.customers;
begin
  if length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'Enter your name' using errcode = 'check_violation';
  end if;
  update public.customers set name = left(trim(p_name), 80)
   where id = auth.uid() returning * into v_c;
  if not found then
    raise exception 'Sign in again' using errcode = 'insufficient_privilege';
  end if;
  return v_c;
end;
$fn$;
grant execute on function public.app_save_profile(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Book
-- ---------------------------------------------------------------------------
-- p = { service_key, answers, slot_date, slot_key, pay_mode, code, note, name,
--       address: {address_line, landmark, lat, lng, label, save} }
create or replace function public.app_book(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid     uuid := auth.uid();
  v_cust    public.customers;
  v_app     public.app_services;
  v_service public.services;
  v_job_sch uuid;
  v_item_sch uuid;
  v_day     date := (p ->> 'slot_date')::date;
  v_slot    text := p ->> 'slot_key';
  v_start   timestamptz;
  v_end     timestamptz;
  v_unit    uuid;
  v_quote   jsonb;
  v_addr    jsonb := p -> 'address';
  v_lat     double precision := (p -> 'address' ->> 'lat')::double precision;
  v_lng     double precision := (p -> 'address' ->> 'lng')::double precision;
  v_area    jsonb := public.get_setting('booking.service_area', '{}'::jsonb);
  v_owner   uuid;
  v_site    extensions.geography;
  v_job     public.jobs;
  v_details jsonb := '{}'::jsonb;
  v_items   jsonb := '[]'::jsonb;
  v_answers jsonb := coalesce(p -> 'answers', '{}'::jsonb);
  v_note    text := nullif(left(trim(coalesce(p ->> 'note', '')), 500), '');
  v_name    text := nullif(left(trim(coalesce(p ->> 'name', '')), 80), '');
  v_tank    jsonb;
  v_i       int := 0;
  v_n       int;
  v_booking public.bookings;
  v_pay     text := coalesce(p ->> 'pay_mode', 'after');
begin
  select * into v_cust from public.customers where id = v_uid;
  if not found then
    raise exception 'Sign in to book' using errcode = 'insufficient_privilege';
  end if;
  if v_name is not null then
    update public.customers set name = v_name where id = v_uid returning * into v_cust;
  end if;
  if v_cust.name is null or length(v_cust.name) < 2 then
    raise exception 'Enter your name' using errcode = 'check_violation';
  end if;
  if v_pay not in ('online', 'after') then
    raise exception 'Choose how you will pay' using errcode = 'check_violation';
  end if;

  select * into v_app from public.app_services where service_key = p ->> 'service_key' and is_listed;
  if not found then
    raise exception 'This service is not available in the app' using errcode = 'no_data_found';
  end if;
  if v_app.bookable_from is not null and v_day < v_app.bookable_from then
    raise exception '% opens for bookings from %', v_app.title, to_char(v_app.bookable_from, 'DD Mon')
      using errcode = 'check_violation';
  end if;
  select * into v_service from public.services where key = v_app.service_key and is_active;
  if not found then
    raise exception 'This service is paused' using errcode = 'no_data_found';
  end if;

  -- address ------------------------------------------------------------------
  if v_lat is null or v_lng is null then
    raise exception 'Place the pin on your home on the map' using errcode = 'check_violation';
  end if;
  if length(trim(coalesce(v_addr ->> 'address_line', ''))) < 5 then
    raise exception 'Enter your house number and street' using errcode = 'check_violation';
  end if;
  v_site := extensions.st_setsrid(extensions.st_makepoint(v_lng, v_lat), 4326)::extensions.geography;
  if (v_area ? 'lat') and extensions.st_distance(v_site,
        extensions.st_setsrid(extensions.st_makepoint((v_area ->> 'lng')::float8, (v_area ->> 'lat')::float8), 4326)::extensions.geography)
      > coalesce((v_area ->> 'radius_km')::numeric, 45) * 1000 then
    raise exception 'Sorry, we do not serve this area yet' using errcode = 'check_violation';
  end if;

  -- slot ---------------------------------------------------------------------
  select b.starts_at, b.ends_at into v_start, v_end from public.slot_bounds(v_day, v_slot) b;
  if v_start is null then
    raise exception 'Choose a time slot' using errcode = 'check_violation';
  end if;
  if v_start < now() + make_interval(mins => public.setting_num('booking.min_lead_minutes', 180)::int) then
    raise exception 'That slot is too soon. Pick a later one.' using errcode = 'check_violation';
  end if;
  if v_day > (now() at time zone 'Asia/Kolkata')::date + public.setting_num('booking.days_ahead', 14)::int then
    raise exception 'That date is too far ahead' using errcode = 'check_violation';
  end if;

  -- one booking at a time per day, so two customers cannot take the last place
  perform pg_advisory_xact_lock(hashtext('booking-slot:' || v_day::text));
  select us.unit_id into v_unit
    from public.unit_services us
    join public.units u on u.id = us.unit_id and u.is_active
    cross join lateral public.unit_slot_load(us.unit_id, v_day, v_slot) l
   where us.service_key = v_app.service_key and l.booked < l.capacity
   order by us.priority, u.sort_order
   limit 1;
  if v_unit is null then
    raise exception 'That slot was just taken. Please pick another.' using errcode = 'check_violation';
  end if;

  -- price --------------------------------------------------------------------
  v_quote := public.app_quote(v_app.service_key, v_answers, p ->> 'code');
  if nullif(trim(coalesce(p ->> 'code', '')), '') is not null and not coalesce((v_quote -> 'code' ->> 'ok')::boolean, false) then
    raise exception '%', coalesce(v_quote -> 'code' ->> 'message', 'This code is not valid') using errcode = 'check_violation';
  end if;

  -- what the crew needs to know, in the service's own fields -----------------
  case v_app.service_key
    when 'water_tank_cleaning' then
      for v_tank in select * from jsonb_array_elements(v_answers -> 'tanks') loop
        v_i := v_i + 1;
        v_items := v_items || jsonb_build_object('label', 'Tank ' || v_i,
          'details', jsonb_strip_nulls(jsonb_build_object(
            'capacity_litres', (v_tank ->> 'capacity_litres')::int,
            'tank_type', v_tank ->> 'tank_type',
            'location_on_site', v_tank ->> 'location_on_site',
            'tank_mounting', case when v_tank ->> 'location_on_site' = 'overhead' then v_tank ->> 'tank_mounting' end)));
      end loop;
    when 'solar_panel_cleaning' then
      v_details := jsonb_build_object('roof_access', coalesce(v_answers ->> 'roof_access', 'stairs'));
      v_items := jsonb_build_array(jsonb_build_object('label', 'Panels',
        'details', jsonb_build_object('panel_count', (v_answers -> 'qty' ->> 'panels')::int,
                                      'mounting', coalesce(v_answers ->> 'mounting', 'rooftop'))));
    when 'bathroom_cleaning' then
      v_n := (v_answers -> 'qty' ->> 'bathrooms')::int;
      for v_i in 1..v_n loop
        v_items := v_items || jsonb_build_object('label', 'Bathroom ' || v_i, 'details', '{}'::jsonb);
      end loop;
    when 'interlock_cleaning' then
      v_details := jsonb_build_object('area_sqft', (v_answers -> 'qty' ->> 'sqft')::int);
      v_items := jsonb_build_array(jsonb_build_object('label', 'Area 1', 'details', '{"area_name": "Area 1"}'::jsonb));
    when 'sofa_shampoo' then
      v_details := jsonb_build_object('seats', (v_answers -> 'qty' ->> 'seats')::int);
      v_items := jsonb_build_array(jsonb_build_object('label', 'Sofa', 'details', '{}'::jsonb));
    when 'carpet_shampoo' then
      v_details := jsonb_build_object('area_sqft', (v_answers -> 'qty' ->> 'sqft')::int);
      v_items := jsonb_build_array(jsonb_build_object('label', 'Carpet', 'details', '{}'::jsonb));
    when 'fan_light_cleaning' then
      v_details := jsonb_build_object('fans', coalesce((v_answers -> 'qty' ->> 'fans')::int, 0),
                                      'lights', coalesce((v_answers -> 'qty' ->> 'lights')::int, 0));
      v_items := jsonb_build_array(jsonb_build_object('label', 'Fans and lights', 'details', '{}'::jsonb));
    else
      v_items := jsonb_build_array(jsonb_build_object('label', v_service.line_item_singular || ' 1', 'details', '{}'::jsonb));
  end case;
  if v_note is not null then
    v_details := v_details || jsonb_build_object('extra_notes', v_note);
  end if;

  select id into v_job_sch from public.service_field_schemas
   where service_id = v_service.id and scope = 'job' and status = 'published';
  select id into v_item_sch from public.service_field_schemas
   where service_id = v_service.id and scope = 'line_item' and status = 'published';

  -- the office person app bookings are filed under ----------------------------
  select p2.id into v_owner from public.profiles p2
   where p2.id = nullif(public.get_setting('booking.owner_sales_rep_id', 'null'::jsonb) #>> '{}', '')::uuid
     and p2.is_active and p2.role in ('sales_rep', 'admin');
  if v_owner is null then
    select p2.id into v_owner from public.profiles p2
     where p2.is_active and p2.role in ('sales_rep', 'admin')
     order by (p2.role = 'sales_rep') desc, p2.is_super_admin desc, p2.created_at
     limit 1;
  end if;

  -- client: one per customer, reused --------------------------------------------
  if v_cust.client_id is null then
    insert into public.clients (name, phone, address_line, landmark, city, location, location_source, notes)
    values (v_cust.name, v_cust.phone, v_addr ->> 'address_line', nullif(v_addr ->> 'landmark', ''),
            'Hyderabad', v_site, 'map_pin', 'Signed up in the customer app')
    returning id into v_cust.client_id;
    update public.customers set client_id = v_cust.client_id where id = v_uid;
  end if;

  insert into public.jobs (
    client_id, service_id, job_field_schema_id, line_item_schema_id, service_details,
    site_location, site_address, site_landmark, scheduled_start, estimated_duration_min,
    created_by_sales_rep_id, checkin_policy_key, quoted_amount, internal_notes, status,
    unit_id, source)
  values (
    v_cust.client_id, v_service.id, v_job_sch, v_item_sch, v_details,
    v_site, left(v_addr ->> 'address_line', 300), nullif(left(v_addr ->> 'landmark', 120), ''),
    v_start, v_app.duration_min,
    v_owner, coalesce(v_service.default_policy_key, (select key from public.checkin_policies where is_default limit 1)),
    (v_quote ->> 'total')::numeric, 'Booked in the app', 'DRAFT',
    v_unit, 'app')
  returning * into v_job;

  v_i := 0;
  for v_tank in select * from jsonb_array_elements(v_items) loop
    v_i := v_i + 1;
    insert into public.job_line_items (job_id, position, schema_id, label, details)
    values (v_job.id, v_i, v_item_sch, v_tank ->> 'label', v_tank -> 'details');
  end loop;

  insert into public.bookings (customer_id, job_id, service_key, answers, lines, slot_date, slot_key, unit_id,
    address, subtotal, discount, total, code_used, code_kind, pay_mode)
  values (v_uid, v_job.id, v_app.service_key, v_answers, v_quote -> 'lines', v_day, v_slot, v_unit,
    jsonb_build_object('address_line', v_addr ->> 'address_line', 'landmark', v_addr ->> 'landmark',
                       'lat', v_lat, 'lng', v_lng),
    (v_quote ->> 'charge')::numeric, (v_quote ->> 'discount')::numeric, (v_quote ->> 'total')::numeric,
    case when (v_quote -> 'code' ->> 'ok')::boolean then v_quote -> 'code' ->> 'code' end,
    case when (v_quote -> 'code' ->> 'ok')::boolean then v_quote -> 'code' ->> 'kind' end,
    v_pay)
  returning * into v_booking;

  update public.jobs set internal_notes = 'App booking ' || v_booking.booking_number
                         || coalesce(' · ' || v_note, '')
   where id = v_job.id;

  if v_booking.code_kind = 'referral' then
    update public.customers set referred_by = (select id from public.customers where referral_code = v_booking.code_used)
     where id = v_uid and referred_by is null;
  end if;

  if coalesce((v_addr ->> 'save')::boolean, false) then
    insert into public.customer_addresses (customer_id, label, address_line, landmark, lat, lng, last_used_at)
    values (v_uid, coalesce(nullif(left(trim(v_addr ->> 'label'), 30), ''), 'Home'),
            left(v_addr ->> 'address_line', 300), nullif(left(v_addr ->> 'landmark', 120), ''), v_lat, v_lng, now());
  elsif (v_addr ->> 'id') is not null then
    update public.customer_addresses set last_used_at = now()
     where id = (v_addr ->> 'id')::uuid and customer_id = v_uid;
  end if;

  insert into public.job_events (job_id, actor_id, actor_role, event_type, to_status, payload)
  values (v_job.id, null, null, 'job.created', v_job.status,
          jsonb_build_object('source', 'app', 'booking', v_booking.booking_number,
                             'service', v_app.service_key, 'units', v_i));

  -- tell the office there is a crew to assign
  begin
    perform public.notify_approvers('booking.new', 'New app booking: ' || v_app.title,
      v_cust.name || ' · ' || to_char(v_start at time zone 'Asia/Kolkata', 'DD Mon, HH12:MI am'),
      '/sales/app', true, v_job.id, null, '{}'::jsonb);
  exception when others then
    null; -- an alert must never block a booking
  end;

  return jsonb_build_object('booking_id', v_booking.id, 'booking_number', v_booking.booking_number,
                            'total', v_booking.total, 'pay_mode', v_booking.pay_mode);
end;
$fn$;
grant execute on function public.app_book(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- My bookings: status in the customer's words, and the crew
-- ---------------------------------------------------------------------------
create or replace function public.app_my_bookings(p_booking_id uuid default null)
returns jsonb
language sql stable
security definer
set search_path = ''
as $fn$
  select coalesce(jsonb_agg(x order by x ->> 'starts_at' desc), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'id', b.id,
        'booking_number', b.booking_number,
        'service_key', b.service_key,
        'title', coalesce(a.title, s.name),
        'lines', b.lines,
        'slot_date', b.slot_date,
        'slot_label', (select sb.label from public.slot_bounds(b.slot_date, b.slot_key) sb),
        'starts_at', j.scheduled_start,
        'address', b.address,
        'subtotal', b.subtotal, 'discount', b.discount, 'total', b.total,
        'code_used', b.code_used,
        'pay_mode', b.pay_mode, 'pay_status', b.pay_status, 'paid_at', b.paid_at,
        'job_status', j.status,
        'payment_marked', exists (select 1 from public.payments pm where pm.job_id = j.id and pm.voided_at is null),
        'crew_name', case when j.assigned_supervisor_id is not null and j.status <> 'CANCELLED' then sup.full_name end,
        -- the crew's phone only on the day of the job, until it is done
        'crew_phone', case when j.assigned_supervisor_id is not null
                            and j.service_date = (now() at time zone 'Asia/Kolkata')::date
                            and j.status not in ('COMPLETED', 'CANCELLED', 'NO_SHOW') then sup.phone end,
        'completed_at', j.completed_at,
        'rating', b.rating, 'rating_comment', b.rating_comment,
        'created_at', b.created_at) as x
        from public.bookings b
        join public.jobs j on j.id = b.job_id
        join public.services s on s.key = b.service_key
        left join public.app_services a on a.service_key = b.service_key
        left join public.profiles sup on sup.id = j.assigned_supervisor_id
       where b.customer_id = auth.uid()
         and (p_booking_id is null or b.id = p_booking_id)
    ) q
$fn$;
grant execute on function public.app_my_bookings(uuid) to authenticated;

-- Before/after photos of a finished job, for its customer.
create or replace function public.app_booking_photos(p_booking_id uuid)
returns table (kind text, label text, storage_bucket text, storage_path text)
language sql stable
security definer
set search_path = ''
as $fn$
  select ph.kind::text, li.label, ph.storage_bucket, coalesce(ph.watermarked_path, ph.storage_path)
    from public.bookings b
    join public.jobs j on j.id = b.job_id and j.status = 'COMPLETED'
    join public.photos ph on ph.job_id = j.id and ph.kind in ('SITE_BEFORE', 'SITE_AFTER')
                         and ph.replaced_at is null
    left join public.job_line_items li on li.id = ph.job_line_item_id
   where b.id = p_booking_id and b.customer_id = auth.uid()
   order by li.position, ph.kind desc
$fn$;
grant execute on function public.app_booking_photos(uuid) to authenticated;

create or replace function public.app_rate_booking(p_booking_id uuid, p_rating int, p_comment text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_b public.bookings;
begin
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Choose 1 to 5 stars' using errcode = 'check_violation';
  end if;
  select b.* into v_b from public.bookings b join public.jobs j on j.id = b.job_id
   where b.id = p_booking_id and b.customer_id = auth.uid() and j.status = 'COMPLETED'
   for update of b;
  if not found then
    raise exception 'You can rate a booking once the job is done' using errcode = 'check_violation';
  end if;
  update public.bookings
     set rating = p_rating, rating_comment = nullif(left(trim(coalesce(p_comment, '')), 1000), ''), rated_at = now()
   where id = p_booking_id;
  insert into public.job_events (job_id, event_type, payload)
  values (v_b.job_id, 'booking.rated', jsonb_build_object('rating', p_rating));
  return jsonb_build_object('google_review_url', public.get_setting('booking.google_review_url', '""'::jsonb) #>> '{}');
end;
$fn$;
grant execute on function public.app_rate_booking(uuid, int, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Online payment (called by the server with the service role only)
-- ---------------------------------------------------------------------------
create or replace function public.app_mark_booking_paid(
  p_gateway text, p_order_id text, p_payment_id text, p_amount numeric
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_bp public.booking_payments;
  v_b  public.bookings;
begin
  select * into v_bp from public.booking_payments
   where gateway = p_gateway and gateway_order_id = p_order_id for update;
  if not found then
    raise exception 'Unknown payment order';
  end if;
  select * into v_b from public.bookings where id = v_bp.booking_id for update;
  if v_bp.status = 'paid' then
    return v_b; -- the redirect and the webhook both report the same payment
  end if;
  if p_amount is not null and p_amount <> v_bp.amount then
    raise exception 'Paid amount % does not match the order %', p_amount, v_bp.amount;
  end if;

  update public.booking_payments
     set status = 'paid', gateway_payment_id = p_payment_id, paid_at = now()
   where id = v_bp.id;
  update public.bookings set pay_status = 'paid', paid_at = now(), pay_mode = 'online'
   where id = v_b.id returning * into v_b;
  insert into public.job_events (job_id, event_type, payload)
  values (v_b.job_id, 'booking.paid_online',
          jsonb_build_object('gateway', p_gateway, 'amount', v_bp.amount, 'payment_id', p_payment_id));
  return v_b;
end;
$fn$;
revoke all on function public.app_mark_booking_paid(text, text, text, numeric) from public, anon, authenticated;
grant execute on function public.app_mark_booking_paid(text, text, text, numeric) to service_role;

-- A paid-online job may only be closed through the prepaid path below, or the
-- supervisor would collect the same money twice.
create or replace function public.payments_guard_prepaid()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if exists (select 1 from public.bookings b where b.job_id = new.job_id and b.pay_status = 'paid')
     and coalesce(current_setting('app.prepaid', true), '') <> 'on' then
    raise exception 'This booking was paid online. Reload the job; there is nothing to collect.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$fn$;

create trigger payments_guard_prepaid
  before insert on public.payments
  for each row execute function public.payments_guard_prepaid();

-- What the supervisor's payment screen needs to know about an app booking.
create or replace function public.job_booking_info(p_job_id uuid)
returns jsonb
language sql stable
security definer
set search_path = ''
as $fn$
  select jsonb_build_object('booking_number', b.booking_number, 'pay_status', b.pay_status,
                            'pay_mode', b.pay_mode, 'total', b.total, 'paid_at', b.paid_at)
    from public.bookings b
   where b.job_id = p_job_id and public.can_see_job(p_job_id)
$fn$;
grant execute on function public.job_booking_info(uuid) to authenticated;

-- The supervisor closes a paid-online job: no money changes hands, the
-- gateway payment is recorded as UPI to the company (already verified), and
-- salaries are worked out from it like any other job. Extra cash for work
-- added on site is allowed with a note.
create or replace function public.record_prepaid_job_payment(
  p_job_id uuid, p_worker_ids uuid[] default '{}', p_extra_cash numeric default 0, p_note text default null
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_b    public.bookings;
  v_day  date;
  v_bp   public.booking_payments;
  v_total numeric;
begin
  select * into v_b from public.bookings where job_id = p_job_id;
  if not found or v_b.pay_status <> 'paid' then
    raise exception 'This job was not paid online' using errcode = 'check_violation';
  end if;
  select service_date into v_day from public.jobs where id = p_job_id;
  if public.app_role() = 'supervisor' and v_day is distinct from (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Payments can only be marked on the day of the job. Call the office to sort out this one.'
      using errcode = 'check_violation';
  end if;

  perform set_config('app.prepaid', 'on', true);
  v_total := public.record_job_payment(p_job_id, v_b.total, coalesce(p_extra_cash, 0), p_worker_ids,
    coalesce(nullif(trim(coalesce(p_note, '')), ''),
             case when coalesce(p_extra_cash, 0) > 0 then null else 'Paid online in the app' end));
  perform set_config('app.prepaid', 'off', true);

  select * into v_bp from public.booking_payments where booking_id = v_b.id and status = 'paid'
   order by paid_at desc limit 1;
  update public.payments
     set proof_kind = 'gateway', reference = v_bp.gateway || ':' || coalesce(v_bp.gateway_payment_id, v_bp.gateway_order_id),
         collected_at = coalesce(v_b.paid_at, now()),
         verified_at = now(), proof_confirmed_at = now()
   where job_id = p_job_id and mode = 'upi' and voided_at is null;
  return v_total;
end;
$fn$;
grant execute on function public.record_prepaid_job_payment(uuid, uuid[], numeric, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Referral reward: when a referred customer's first job is done, the referrer
-- gets a single-use code of their own.
-- ---------------------------------------------------------------------------
create or replace function public.trg_referral_reward()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_b   public.bookings;
  v_ref uuid;
  v_cfg jsonb := public.get_setting('booking.referral', '{}'::jsonb);
  v_code text;
begin
  if new.status <> 'COMPLETED' or old.status = 'COMPLETED' or new.source <> 'app' then
    return new;
  end if;
  select * into v_b from public.bookings where job_id = new.id and code_kind = 'referral';
  if not found then return new; end if;
  select id into v_ref from public.customers where referral_code = v_b.code_used;
  if v_ref is null or coalesce((v_cfg ->> 'reward_amount')::numeric, 0) <= 0 then return new; end if;
  if exists (select 1 from public.offers where owner_customer_id = v_ref and description like '%' || v_b.booking_number) then
    return new;
  end if;
  v_code := 'RW-' || substr(public.new_referral_code(), 3);
  insert into public.offers (code, description, kind, value, valid_from, valid_to, max_uses, per_customer, owner_customer_id)
  values (v_code, 'Referral reward for ' || v_b.booking_number, 'flat', (v_cfg ->> 'reward_amount')::numeric,
          (now() at time zone 'Asia/Kolkata')::date,
          (now() at time zone 'Asia/Kolkata')::date + coalesce((v_cfg ->> 'reward_valid_days')::int, 90),
          1, 1, v_ref);
  return new;
end;
$fn$;

create trigger jobs_referral_reward
  after update of status on public.jobs
  for each row execute function public.trg_referral_reward();

-- ---------------------------------------------------------------------------
-- Office side
-- ---------------------------------------------------------------------------
create or replace function public.assign_job_supervisor(p_job_id uuid, p_supervisor_id uuid)
returns public.jobs
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_old public.jobs;
  v_job public.jobs;
begin
  if not (public.is_admin() or public.is_sales_rep()) then
    raise exception 'Only the office can assign a crew' using errcode = 'insufficient_privilege';
  end if;
  select * into v_old from public.jobs where id = p_job_id for update;
  if not found then raise exception 'Job not found'; end if;
  if v_old.status not in ('DRAFT', 'ASSIGNED') then
    raise exception 'This job has started; use Reschedule instead' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.profiles where id = p_supervisor_id and role = 'supervisor' and is_active) then
    raise exception 'Choose an active supervisor' using errcode = 'check_violation';
  end if;

  update public.jobs set assigned_supervisor_id = p_supervisor_id, status = 'ASSIGNED'
   where id = p_job_id returning * into v_job;
  insert into public.job_events (job_id, actor_id, actor_role, event_type, from_status, to_status, payload)
  values (p_job_id, auth.uid(), public.app_role(), 'job.assigned', v_old.status, 'ASSIGNED',
          jsonb_build_object('from', v_old.assigned_supervisor_id, 'to', p_supervisor_id));
  perform public.enqueue_recompute(v_old.assigned_supervisor_id, v_old.service_date);
  perform public.enqueue_recompute(p_supervisor_id, v_job.service_date);
  return v_job;
end;
$fn$;
grant execute on function public.assign_job_supervisor(uuid, uuid) to authenticated;

create or replace function public.set_unit_capacity(p_unit_id uuid, p_day date, p_slot_key text, p_capacity int)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not (public.is_admin() or public.is_sales_rep()) then
    raise exception 'Only the office can change capacity' using errcode = 'insufficient_privilege';
  end if;
  if p_capacity is null then
    delete from public.unit_capacity where unit_id = p_unit_id and day = p_day and slot_key = p_slot_key;
  else
    insert into public.unit_capacity (unit_id, day, slot_key, capacity, updated_by)
    values (p_unit_id, p_day, p_slot_key, p_capacity, auth.uid())
    on conflict (unit_id, day, slot_key)
    do update set capacity = excluded.capacity, updated_by = excluded.updated_by, updated_at = now();
  end if;
end;
$fn$;
grant execute on function public.set_unit_capacity(uuid, date, text, int) to authenticated;

create or replace function public.set_unit_default(p_unit_id uuid, p_slot_capacity int)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not (public.is_admin() or public.is_sales_rep()) then
    raise exception 'Only the office can change capacity' using errcode = 'insufficient_privilege';
  end if;
  update public.units set slot_capacity = p_slot_capacity where id = p_unit_id;
end;
$fn$;
grant execute on function public.set_unit_default(uuid, int) to authenticated;

create or replace function public.set_supervisor_unit(p_profile_id uuid, p_unit_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not (public.is_admin() or public.is_sales_rep()) then
    raise exception 'Only the office can change units' using errcode = 'insufficient_privilege';
  end if;
  update public.profiles set unit_id = p_unit_id where id = p_profile_id and role = 'supervisor';
end;
$fn$;
grant execute on function public.set_supervisor_unit(uuid, uuid) to authenticated;

create or replace function public.set_app_service(
  p_service_key text, p_pricing jsonb, p_is_listed boolean, p_bookable_from date,
  p_tagline text default null, p_duration_min int default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_item jsonb;
begin
  if not (public.is_admin() or public.is_sales_rep()) then
    raise exception 'Only the office can change prices' using errcode = 'insufficient_privilege';
  end if;
  for v_item in select * from jsonb_array_elements(p_pricing -> 'items') loop
    if coalesce((v_item ->> 'price')::numeric, -1) < 0
       or coalesce((v_item ->> 'min')::numeric, 0) > coalesce((v_item ->> 'max')::numeric, 0) then
      raise exception 'Check the price and the minimum and maximum for %', v_item ->> 'label'
        using errcode = 'check_violation';
    end if;
  end loop;
  update public.app_services
     set pricing = p_pricing, is_listed = p_is_listed, bookable_from = p_bookable_from,
         tagline = coalesce(p_tagline, tagline), duration_min = coalesce(p_duration_min, duration_min),
         updated_by = auth.uid(), updated_at = now()
   where service_key = p_service_key;
end;
$fn$;
grant execute on function public.set_app_service(text, jsonb, boolean, date, text, int) to authenticated;

create or replace function public.save_offer(p jsonb)
returns public.offers
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_o public.offers;
begin
  if not (public.is_admin() or public.is_sales_rep()) then
    raise exception 'Only the office can manage offers' using errcode = 'insufficient_privilege';
  end if;
  insert into public.offers (code, description, kind, value, max_discount, min_order, service_keys,
                             valid_from, valid_to, max_uses, per_customer, first_booking_only, is_active, created_by)
  values (upper(trim(p ->> 'code')), coalesce(p ->> 'description', ''), p ->> 'kind', (p ->> 'value')::numeric,
          nullif(p ->> 'max_discount', '')::numeric, coalesce(nullif(p ->> 'min_order', '')::numeric, 0),
          case when jsonb_typeof(p -> 'service_keys') = 'array' and jsonb_array_length(p -> 'service_keys') > 0
               then array(select jsonb_array_elements_text(p -> 'service_keys')) end,
          nullif(p ->> 'valid_from', '')::date, nullif(p ->> 'valid_to', '')::date,
          nullif(p ->> 'max_uses', '')::int, coalesce(nullif(p ->> 'per_customer', '')::int, 1),
          coalesce((p ->> 'first_booking_only')::boolean, false), coalesce((p ->> 'is_active')::boolean, true), auth.uid())
  on conflict (code) do update set
    description = excluded.description, kind = excluded.kind, value = excluded.value,
    max_discount = excluded.max_discount, min_order = excluded.min_order, service_keys = excluded.service_keys,
    valid_from = excluded.valid_from, valid_to = excluded.valid_to, max_uses = excluded.max_uses,
    per_customer = excluded.per_customer, first_booking_only = excluded.first_booking_only,
    is_active = excluded.is_active
  where public.offers.owner_customer_id is null
  returning * into v_o;
  if v_o.code is null then
    raise exception 'That code is taken' using errcode = 'unique_violation';
  end if;
  return v_o;
end;
$fn$;
grant execute on function public.save_offer(jsonb) to authenticated;

create or replace function public.set_booking_setting(p_key text, p_value jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not (public.is_admin() or public.is_sales_rep()) then
    raise exception 'Only the office can change booking settings' using errcode = 'insufficient_privilege';
  end if;
  if p_key not like 'booking.%' then
    raise exception 'Not a booking setting';
  end if;
  insert into public.app_settings (key, value, updated_by) values (p_key, p_value, auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
end;
$fn$;
grant execute on function public.set_booking_setting(text, jsonb) to authenticated;
