create table if not exists public.booking_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.booking_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  resource text not null check (resource in ('domek-01', 'domek-02', 'sala')),
  start_date date not null,
  end_date date not null,
  guest_count integer not null check (guest_count > 0),
  full_name text not null check (char_length(btrim(full_name)) between 1 and 100),
  email text not null check (
    char_length(email) between 3 and 254
    and position('@' in email) > 1
  ),
  phone text not null default '' check (char_length(phone) <= 40),
  message text not null default '' check (char_length(message) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  decided_at timestamptz,
  constraint booking_dates_are_valid check (
    (resource = 'sala' and end_date >= start_date)
    or (resource <> 'sala' and end_date > start_date)
  ),
  constraint cabin_guest_limit check (
    resource = 'sala' or guest_count <= 5
  ),
  constraint booking_decision_timestamp check (
    (status = 'pending' and decided_at is null)
    or (status <> 'pending' and decided_at is not null)
  )
);

alter table public.booking_admins enable row level security;
alter table public.booking_requests enable row level security;

revoke all on table public.booking_admins from anon, authenticated;
revoke all on table public.booking_requests from anon, authenticated;
grant insert (resource, start_date, end_date, guest_count, full_name, email, phone, message)
  on table public.booking_requests to anon, authenticated;
grant select on table public.booking_requests to authenticated;

drop policy if exists "Public can submit pending requests" on public.booking_requests;
create policy "Public can submit pending requests"
  on public.booking_requests for insert to anon, authenticated
  with check (status = 'pending' and decided_at is null);

create or replace function public.is_booking_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.booking_admins
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_booking_admin() from public, anon;
grant execute on function public.is_booking_admin() to authenticated;

drop policy if exists "Booking admins can view requests" on public.booking_requests;
create policy "Booking admins can view requests"
  on public.booking_requests for select to authenticated
  using ((select public.is_booking_admin()));

create or replace function public.accept_booking_request(request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_request public.booking_requests%rowtype;
begin
  if not (select public.is_booking_admin()) then
    raise exception using errcode = '42501', message = 'Brak uprawnień administratora.';
  end if;

  select * into current_request
  from public.booking_requests
  where id = request_id
  for update;

  if not found or current_request.status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'To zapytanie nie oczekuje już na decyzję.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(current_request.resource, 0));

  if exists (
    select 1
    from public.booking_requests existing
    where existing.resource = current_request.resource
      and existing.status = 'accepted'
      and daterange(
        existing.start_date,
        case when existing.resource = 'sala' then existing.end_date + 1 else existing.end_date end,
        '[)'
      ) && daterange(
        current_request.start_date,
        case when current_request.resource = 'sala' then current_request.end_date + 1 else current_request.end_date end,
        '[)'
      )
  ) then
    raise exception using errcode = '23P01', message = 'Ten termin został już zajęty.';
  end if;

  update public.booking_requests
  set status = 'accepted', decided_at = now()
  where id = current_request.id;
end;
$$;

create or replace function public.decline_booking_request(request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.is_booking_admin()) then
    raise exception using errcode = '42501', message = 'Brak uprawnień administratora.';
  end if;

  update public.booking_requests
  set status = 'declined', decided_at = now()
  where id = request_id and status = 'pending';

  if not found then
    raise exception using errcode = 'P0001', message = 'To zapytanie nie oczekuje już na decyzję.';
  end if;
end;
$$;

create or replace function public.cancel_booking_request(request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.is_booking_admin()) then
    raise exception using errcode = '42501', message = 'Brak uprawnień administratora.';
  end if;

  update public.booking_requests
  set status = 'cancelled', decided_at = now()
  where id = request_id and status = 'accepted';

  if not found then
    raise exception using errcode = 'P0001', message = 'Nie można anulować tego zapytania.';
  end if;
end;
$$;

revoke all on function public.accept_booking_request(uuid) from public, anon;
revoke all on function public.decline_booking_request(uuid) from public, anon;
revoke all on function public.cancel_booking_request(uuid) from public, anon;
grant execute on function public.accept_booking_request(uuid) to authenticated;
grant execute on function public.decline_booking_request(uuid) to authenticated;
grant execute on function public.cancel_booking_request(uuid) to authenticated;

create or replace function public.get_public_availability(
  p_resource text,
  p_from date,
  p_to date
)
returns table (
  resource text,
  start_date date,
  end_date date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_resource is null or p_resource not in ('domek-01', 'domek-02', 'sala') then
    raise exception using errcode = '22023', message = 'Nieprawidłowy obiekt.';
  end if;

  if p_from is null
    or p_to is null
    or p_from < current_date
    or p_to <= p_from
    or p_to - p_from > 370
    or p_to > current_date + 370
  then
    raise exception using errcode = '22023', message = 'Nieprawidłowy zakres dat.';
  end if;

  return query
  select booking.resource, booking.start_date, booking.end_date
  from public.booking_requests as booking
  where booking.resource = p_resource
    and booking.status = 'accepted'
    and daterange(
      booking.start_date,
      case
        when booking.resource = 'sala' then booking.end_date + 1
        else booking.end_date
      end,
      '[)'
    ) && daterange(p_from, p_to, '[)')
  order by booking.start_date;
end;
$$;

revoke all on function public.get_public_availability(text, date, date)
  from public, anon, authenticated;
grant execute on function public.get_public_availability(text, date, date)
  to anon, authenticated;
