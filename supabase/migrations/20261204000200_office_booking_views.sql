-- ============================================================================
-- Office views for app bookings: which unit each supervisor is in, and the
-- capacity grid (jobs booked against each unit's slots).
-- ============================================================================

create or replace function public.supervisor_units()
returns table (id uuid, full_name text, unit_id uuid)
language sql stable
security definer
set search_path = ''
as $fn$
  select p.id, p.full_name, p.unit_id
    from public.profiles p
   where p.role = 'supervisor' and p.is_active
     and (public.is_admin() or public.is_sales_rep())
   order by p.full_name
$fn$;
grant execute on function public.supervisor_units() to authenticated;

create or replace function public.app_capacity_grid(p_from date, p_days int default 14)
returns table (unit_id uuid, day date, slot_key text, label text, capacity int, booked int, is_override boolean)
language sql stable
security definer
set search_path = ''
as $fn$
  select u.id, d::date, s ->> 'key', s ->> 'label', l.capacity, l.booked,
         exists (select 1 from public.unit_capacity c
                  where c.unit_id = u.id and c.day = d::date and c.slot_key = s ->> 'key')
    from public.units u
   cross join generate_series(p_from, p_from + least(greatest(p_days, 1), 60) - 1, interval '1 day') d
   cross join jsonb_array_elements(public.get_setting('booking.slots', '[]'::jsonb)) with ordinality as e(s, ord)
   cross join lateral public.unit_slot_load(u.id, d::date, s ->> 'key') l
   where u.is_active and (public.is_admin() or public.is_sales_rep())
   order by u.sort_order, d, e.ord
$fn$;
grant execute on function public.app_capacity_grid(date, int) to authenticated;
