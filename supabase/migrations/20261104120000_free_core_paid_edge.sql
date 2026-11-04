-- Free core, paid edge (Mags, 4 November 2026). Planning is free for everyone: unlimited payments,
-- budget, reminders, health score, every currency, the couple signed in. One purchase per wedding
-- unlocks the paid edge: contract checks, the Protection Kit and Pay this safely, the cash plan,
-- scanning, voice notes and the briefing, the currency-move view, and sharing with up to 5 people.
--
-- The one paid flag is weddings.unlocked_at: only complete_purchase sets it, when Stripe confirms a
-- payment on the server. Everything below checks it through public.wedding_paid().
--
-- Price: the first 200 paid weddings get the founding price (£29, US$39, €35), then the full price
-- (£49, US$59, €55). One count across all currencies, kept separately for test and live payments.
-- A place is held while its checkout is open, so two buyers can't both take the last one.

create function public.wedding_paid(w uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select unlocked_at is not null from public.weddings where id = w), false)
$$;
revoke execute on function public.wedding_paid(uuid) from public, anon;
grant execute on function public.wedding_paid(uuid) to authenticated;

-- ---------------------------------------------------------------- no more free limits

drop trigger payments_free_limit on public.payments;
drop function public.enforce_free_limit();

-- Scanning and contract checks are in the paid edge: none while free, 100 once paid.
create or replace function public.document_reads_allowed(w uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select case when public.wedding_paid(w) then 100 else 0 end
$$;

create or replace function public.claim_document_read(p_wedding uuid, p_document uuid, p_kind text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  used int;
  rid uuid;
begin
  if public.member_role_in(p_wedding) not in ('owner', 'partner', 'planner') or public.member_role_in(p_wedding) is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if not public.wedding_paid(p_wedding) then raise exception 'locked' using errcode = 'P0001'; end if;
  if p_kind not in ('scan', 'contract_check') then raise exception 'bad_kind' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.documents where id = p_document and wedding_id = p_wedding) then
    raise exception 'document_not_found' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_wedding::text)); -- two reads at once can't both take the last one
  select count(*) into used from public.ai_usage where wedding_id = p_wedding and kind in ('scan', 'contract_check');
  if used >= public.document_reads_allowed(p_wedding) then
    raise exception 'ai_limit' using errcode = 'P0001';
  end if;
  insert into public.ai_usage (wedding_id, member_id, kind, document_id)
  values (p_wedding, public.my_member_id(p_wedding), p_kind, p_document) returning id into rid;
  return rid;
end $$;

-- ---------------------------------------------------------------- sharing

-- Free: the couple (owner and one partner). Paid: up to 5 people, including a planner and family.
create or replace function public.enforce_seats() returns trigger
language plpgsql set search_path = '' as $$
declare
  taken int;
  allowed int;
begin
  if new.status = 'removed' then return new; end if;
  perform 1 from public.weddings where id = new.wedding_id for update; -- serialise seat changes per wedding
  if new.role in ('planner', 'family') and not public.wedding_paid(new.wedding_id) then
    raise exception 'locked' using errcode = 'P0001', hint = new.role::text;
  end if;
  allowed := case new.role when 'owner' then 2 when 'partner' then 2 when 'planner' then 1 else 2 end;
  select count(*) into taken from public.members
  where wedding_id = new.wedding_id and status <> 'removed' and id <> new.id
    and (case when new.role in ('owner', 'partner') then role in ('owner', 'partner') else role = new.role end);
  if taken >= allowed then
    raise exception 'seat_full' using errcode = 'P0001', hint = new.role::text;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- contract checks and the Kit

-- Existing checks and confirmations stay readable; new ones need the paid edge.
drop policy contract_checks_all on public.contract_checks;
drop policy booking_confirmations_all on public.booking_confirmations;

create policy contract_checks_read on public.contract_checks for select to authenticated
  using (public.member_role_in(wedding_id) in ('owner', 'partner', 'planner'));
create policy contract_checks_delete on public.contract_checks for delete to authenticated
  using (public.member_role_in(wedding_id) in ('owner', 'partner', 'planner'));
create policy contract_checks_add on public.contract_checks for insert to authenticated
  with check (public.member_role_in(wedding_id) in ('owner', 'partner', 'planner') and public.wedding_paid(wedding_id));
create policy contract_checks_change on public.contract_checks for update to authenticated
  using (public.member_role_in(wedding_id) in ('owner', 'partner', 'planner'))
  with check (public.member_role_in(wedding_id) in ('owner', 'partner', 'planner') and public.wedding_paid(wedding_id));

create policy booking_confirmations_read on public.booking_confirmations for select to authenticated
  using (public.member_role_in(wedding_id) in ('owner', 'partner', 'planner'));
create policy booking_confirmations_delete on public.booking_confirmations for delete to authenticated
  using (public.member_role_in(wedding_id) in ('owner', 'partner', 'planner'));
create policy booking_confirmations_add on public.booking_confirmations for insert to authenticated
  with check (public.member_role_in(wedding_id) in ('owner', 'partner', 'planner') and public.wedding_paid(wedding_id));
create policy booking_confirmations_change on public.booking_confirmations for update to authenticated
  using (public.member_role_in(wedding_id) in ('owner', 'partner', 'planner'))
  with check (public.member_role_in(wedding_id) in ('owner', 'partner', 'planner') and public.wedding_paid(wedding_id));

-- ---------------------------------------------------------------- cash plan for the day

-- Who hands over each envelope, and when, is the paid cash plan. Clearing it is always allowed.
create function public.enforce_cash_plan() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.handover_time is not null or new.handover_note is not null or new.handover_by is not null)
     and (tg_op = 'INSERT' or (new.handover_time, new.handover_note, new.handover_by) is distinct from (old.handover_time, old.handover_note, old.handover_by))
     and not public.wedding_paid(new.wedding_id) then
    raise exception 'locked' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.enforce_cash_plan() from public, anon, authenticated;

create trigger payments_cash_plan before insert or update of handover_time, handover_note, handover_by on public.payments
for each row execute function public.enforce_cash_plan();

-- ---------------------------------------------------------------- purchases and the founding price

alter table public.purchases
  alter column stripe_session_id drop not null,
  add column price_tier text not null default 'full' check (price_tier in ('founding', 'full')),
  add column held_until timestamptz;
alter table public.purchases drop constraint purchases_status_check;
alter table public.purchases add constraint purchases_status_check
  check (status in ('open', 'paid', 'expired', 'failed', 'cancelled'));
alter table public.purchases alter column price_tier drop default;

-- The two purchases made before this change were Stripe test payments at the old £49 price: they
-- stay paid at the full price and don't take founding places.

-- Prices, tax included, in minor units. The app shows the same numbers (src/lib/billing.ts).
create function public.price_minor(p_currency text, p_tier text) returns bigint
language sql immutable set search_path = '' as $$
  select case upper(p_currency) || ':' || p_tier
    when 'GBP:founding' then 2900 when 'GBP:full' then 4900
    when 'USD:founding' then 3900 when 'USD:full' then 5900
    when 'EUR:founding' then 3500 when 'EUR:full' then 5500
  end
$$;

-- Founding places taken: paid ones, plus ones held by a checkout that's still open. Stripe closes a
-- checkout after 30 minutes and tells us (expire_purchase); a hold also lapses after two hours in
-- case that message never comes.
create function public.founding_places_taken(p_live boolean) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.purchases
  where price_tier = 'founding' and livemode = p_live
    and (status = 'paid' or (status = 'open' and held_until > now()))
$$;

create function public.founding_places_left(p_live boolean default false) returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(0, 200 - public.founding_places_taken(p_live))
$$;

-- Starts a purchase: works out the price and holds a founding place if one is left. One at a time
-- across every wedding, so the last place can only go to one buyer. Server only.
create function public.begin_purchase(p_wedding uuid, p_buyer uuid, p_currency text, p_live boolean)
returns table (purchase_id uuid, amount_minor bigint, currency text, price_tier text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  tier text;
  cur text := upper(p_currency);
  pid uuid;
begin
  if cur not in ('GBP', 'USD', 'EUR') then raise exception 'bad_currency' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('tondolo:founding_places'));
  if public.wedding_paid(p_wedding) then raise exception 'already_unlocked' using errcode = 'P0001'; end if;
  -- A wedding that starts again lets go of the place its earlier checkout held.
  update public.purchases set status = 'cancelled'
  where wedding_id = p_wedding and status = 'open' and stripe_session_id is null;
  tier := case when public.founding_places_taken(p_live) < 200 then 'founding' else 'full' end;
  insert into public.purchases (wedding_id, buyer, currency, amount_minor, price_tier, livemode, held_until)
  values (p_wedding, p_buyer, cur, public.price_minor(cur, tier), tier, p_live, now() + interval '2 hours')
  returning id into pid;
  return query select pid, public.price_minor(cur, tier), cur, tier;
end $$;

-- Links the Stripe checkout to the purchase it was opened for.
create function public.attach_purchase_session(p_purchase uuid, p_session text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.purchases set stripe_session_id = p_session where id = p_purchase and status = 'open' and stripe_session_id is null;
  if not found then raise exception 'unknown_purchase' using errcode = 'P0001'; end if;
end $$;

-- Lets go of a held place when Stripe couldn't open the checkout.
create function public.cancel_purchase(p_purchase uuid) returns void
language sql security definer set search_path = '' as $$
  update public.purchases set status = 'cancelled' where id = p_purchase and status = 'open'
$$;

-- A checkout that expired or whose payment failed never unlocks, and frees its place.
create or replace function public.expire_purchase(p_session text) returns void
language sql security definer set search_path = '' as $$
  update public.purchases set status = 'expired' where stripe_session_id = p_session and status = 'open'
$$;

create function public.fail_purchase(p_session text) returns void
language sql security definer set search_path = '' as $$
  update public.purchases set status = 'failed' where stripe_session_id = p_session and status = 'open'
$$;

-- Unchanged in effect: a confirmed payment of the exact amount offered unlocks the wedding, once.
-- Money Stripe has taken is always honoured, even if the checkout had been marked closed.
create or replace function public.complete_purchase(p_session text, p_amount bigint, p_currency text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.purchases;
begin
  select * into p from public.purchases where stripe_session_id = p_session for update;
  if p.id is null then raise exception 'unknown_session' using errcode = 'P0001'; end if;
  if p.amount_minor <> p_amount or p.currency <> upper(p_currency) then
    raise exception 'amount_mismatch' using errcode = 'P0001';
  end if;
  if p.status <> 'paid' then
    update public.purchases set status = 'paid', paid_at = now() where id = p.id;
  end if;
  update public.weddings set unlocked_at = coalesce(unlocked_at, now()) where id = p.wedding_id;
  return p.wedding_id;
end $$;

-- The plan anyone in the wedding can see: free, or the full app at the founding or full price.
create function public.wedding_plan(w uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when public.member_role_in(w) is null then null
    when not public.wedding_paid(w) then 'free'
    else coalesce((select price_tier from public.purchases where wedding_id = w and status = 'paid' order by paid_at limit 1), 'full')
  end
$$;

revoke execute on function public.price_minor(text, text), public.founding_places_taken(boolean),
  public.begin_purchase(uuid, uuid, text, boolean), public.attach_purchase_session(uuid, text),
  public.cancel_purchase(uuid), public.expire_purchase(text), public.fail_purchase(text),
  public.complete_purchase(text, bigint, text) from public, anon, authenticated;
revoke execute on function public.founding_places_left(boolean), public.wedding_plan(uuid) from public, anon;
grant execute on function public.founding_places_left(boolean), public.wedding_plan(uuid) to authenticated;

-- ---------------------------------------------------------------- the Tondolo promise

-- "If Tondolo hasn't saved you more than you paid for it, tell us within 30 days after your wedding
-- and we'll refund you in full." A claim is sent to Mags by email; nothing is refunded automatically.
create table public.promise_claims (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id) on delete cascade,
  purchase_id uuid references public.purchases (id) on delete set null,
  claimed_by uuid references auth.users (id) on delete set null,
  words text not null check (char_length(btrim(words)) between 1 and 2000),
  created_at timestamptz not null default now(),
  emailed_at timestamptz
);
create index promise_claims_wedding on public.promise_claims (wedding_id, created_at desc);
alter table public.promise_claims enable row level security;
create policy promise_claims_owner on public.promise_claims for select to authenticated
  using (public.member_role_in(wedding_id) = 'owner');
revoke all on public.promise_claims from anon, authenticated;
grant select on public.promise_claims to authenticated;

-- Open from the purchase until 30 days after the wedding date (inclusive).
create function public.promise_open(w uuid, p_today date) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.wedding_paid(w)
     and coalesce(p_today <= (select wedding_date + 30 from public.weddings where id = w), false)
$$;

-- Records a claim for the server to email. The owner (who paid) claims, while the promise is open.
-- Server only: called by the claim-promise function on the owner's behalf.
create function public.record_promise_claim(p_wedding uuid, p_owner uuid, p_words text, p_today date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if not exists (select 1 from public.members where wedding_id = p_wedding and user_id = p_owner and role = 'owner' and status = 'active') then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  if not public.promise_open(p_wedding, p_today) then raise exception 'promise_closed' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(p_words, ''))) = 0 then raise exception 'empty' using errcode = 'P0001'; end if;
  if exists (select 1 from public.promise_claims where wedding_id = p_wedding and emailed_at > now() - interval '1 day') then
    raise exception 'already_claimed' using errcode = 'P0001';
  end if;
  insert into public.promise_claims (wedding_id, purchase_id, claimed_by, words)
  values (p_wedding, (select id from public.purchases where wedding_id = p_wedding and status = 'paid' order by paid_at limit 1),
          p_owner, left(btrim(p_words), 2000))
  returning id into cid;
  return cid;
end $$;

revoke execute on function public.record_promise_claim(uuid, uuid, text, date) from public, anon, authenticated;
revoke execute on function public.promise_open(uuid, date) from public, anon;
grant execute on function public.promise_open(uuid, date) to authenticated;
