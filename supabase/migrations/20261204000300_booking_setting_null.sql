-- "No value" for a booking setting (e.g. app bookings filed under the default
-- office person) arrives as SQL null; store it as JSON null.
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
  insert into public.app_settings (key, value, updated_by)
  values (p_key, coalesce(p_value, 'null'::jsonb), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
end;
$fn$;
