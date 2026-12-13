-- Guests: setting up a wedding without an email (user test, 1 December 2026). A guest is a Supabase
-- anonymous user: signed in on one phone, with no email. They can use everything that's free. Two
-- things wait until they add an email, because each one needs a way to reach them:
--   inviting someone (an invite is an email from Tondolo, and an account with no email mustn't be
--   able to send those), and paying (the receipt, and the full app, must be tied to an email).
-- Scanning and questions are part of the paid app, so a guest can't use them either.

create or replace function public.is_guest_user(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select u.is_anonymous from auth.users u where u.id = uid), false)
$$;
revoke execute on function public.is_guest_user(uuid) from public, anon, authenticated;

create or replace function public.guests_cannot_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'invited' and (
    public.is_guest_user(auth.uid())
    or public.is_guest_user((select m.user_id from public.members m where m.id = new.invited_by))
  ) then
    raise exception 'add_email' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.guests_cannot_invite() from public, anon, authenticated;
create trigger members_guests_cannot_invite before insert or update on public.members
  for each row execute function public.guests_cannot_invite();

create or replace function public.guests_cannot_buy() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_guest_user(new.buyer) then raise exception 'add_email' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke execute on function public.guests_cannot_buy() from public, anon, authenticated;
create trigger purchases_guests_cannot_buy before insert on public.purchases
  for each row execute function public.guests_cannot_buy();
