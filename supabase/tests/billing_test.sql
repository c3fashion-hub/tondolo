-- Buying Tondolo: the founding price for the first 200 paid weddings, then the full price; one count
-- across currencies, held while a checkout is open so the last place can't go twice. Only the
-- server records and completes purchases, and only a confirmed payment unlocks. Rolls back; ends
-- with ALL BILLING TESTS PASSED.
begin;

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ade@example.test'),
  ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sam@example.test'),
  ('00000000-0000-4000-8000-0000000000f3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'joy@example.test'),
  ('00000000-0000-4000-8000-0000000000f4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'kemi@example.test'),
  ('00000000-0000-4000-8000-0000000000f5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'filler@example.test');

create function pg_temp.act_as(who text) returns void language plpgsql as $$
declare ids jsonb := '{"ade":"f1","sam":"f2","joy":"f3","kemi":"f4","filler":"f5"}';
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000' || (ids ->> who), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function pg_temp.expect_error(stmt text, expected text, label text) returns void language plpgsql as $$
begin
  execute stmt;
  raise exception 'FAILED: % (no error raised)', label;
exception when others then
  if sqlerrm like 'FAILED:%' then raise; end if;
  if position(expected in sqlerrm) = 0 and sqlstate <> expected then
    raise exception 'FAILED: % (got "%" / %)', label, sqlerrm, sqlstate;
  end if;
end $$;

-- Starts a purchase as the server does and keeps its id, amount and tier under t.<name>.
create function pg_temp.begin(name text, w text, who text, cur text) returns void language plpgsql as $$
declare r record;
begin
  select * into r from public.begin_purchase(current_setting(w)::uuid, ('00000000-0000-4000-8000-0000000000' || who)::uuid, cur, false);
  perform set_config('t.' || name, r.purchase_id::text, true);
  perform set_config('t.' || name || '_amount', r.amount_minor::text, true);
  perform set_config('t.' || name || '_tier', r.price_tier, true);
end $$;

-- Before this change: the two purchases already made were £49 test payments. They stay paid at the
-- full price and take no founding places.
do $$ begin
  assert not exists (select 1 from public.purchases where price_tier = 'founding' and created_at < '2026-11-04'), 'earlier purchases are full price';
  assert not exists (select 1 from public.purchases p join public.weddings w on w.id = p.wedding_id where p.status = 'paid' and w.unlocked_at is null), 'every paid purchase''s wedding is paid';
end $$;

select pg_temp.act_as('ade');
select set_config('t.wid', public.create_wedding('GBP', '2027-06-26', 'Porto, Portugal', 'Ade & Sam', 5800000, true, 'Ade')::text, true);
select set_config('t.sam', public.invite_member(current_setting('t.wid')::uuid, 'partner', 'Sam', 'sam@example.test'), true);
reset role;
select pg_temp.act_as('sam'); select public.accept_invite(current_setting('t.sam')); reset role;
select pg_temp.act_as('joy');  select set_config('t.w2', public.create_wedding('GBP', '2027-08-14', 'Lagos, Nigeria', 'Joy & Tobi', null, false, 'Joy')::text, true); reset role;
select pg_temp.act_as('kemi'); select set_config('t.w3', public.create_wedding('EUR', '2027-09-04', 'Lisbon, Portugal', 'Kemi & Luc', null, false, 'Kemi')::text, true); reset role;
select pg_temp.act_as('filler'); select set_config('t.fill', public.create_wedding('GBP', '2027-10-01', 'Leeds', null, null, false, 'Filler')::text, true); reset role;

-- Nobody signed in can start, record, complete or unlock a purchase themselves, or set its price.
select pg_temp.act_as('ade');
select pg_temp.expect_error($$insert into public.purchases (wedding_id, stripe_session_id, currency, amount_minor, price_tier) values (current_setting('t.wid')::uuid, 'cs_test_fake', 'GBP', 1, 'founding')$$, '42501', 'the app can''t record a purchase');
select pg_temp.expect_error($$select * from public.begin_purchase(current_setting('t.wid')::uuid, auth.uid(), 'GBP', false)$$, '42501', 'the app can''t start a purchase');
select pg_temp.expect_error($$select public.complete_purchase('cs_test_fake', 2900, 'gbp')$$, '42501', 'the app can''t complete a purchase');
select pg_temp.expect_error($$update public.weddings set unlocked_at = now() where id = current_setting('t.wid')::uuid$$, '42501', 'the app can''t unlock a wedding');
select pg_temp.expect_error($$select public.price_minor('GBP', 'founding')$$, '42501', 'prices are worked out on the server');
do $$ begin
  assert public.founding_places_left(false) between 0 and 200, 'anyone signed in can see how many founding places are left';
  assert public.wedding_plan(current_setting('t.wid')::uuid) = 'free', 'a new wedding is free';
end $$;
reset role;

-- Prices, tax included.
do $$ begin
  assert public.price_minor('GBP', 'founding') = 2900 and public.price_minor('GBP', 'full') = 4900, 'pounds';
  assert public.price_minor('USD', 'founding') = 3900 and public.price_minor('USD', 'full') = 5900, 'dollars';
  assert public.price_minor('EUR', 'founding') = 3500 and public.price_minor('EUR', 'full') = 5500, 'euros';
end $$;

-- 199 founding places already paid for (test payments; live ones are counted separately).
select set_config('t.live_left', public.founding_places_left(true)::text, true);
insert into public.purchases (wedding_id, currency, amount_minor, price_tier, livemode, status, paid_at)
select current_setting('t.fill')::uuid, (array['GBP', 'USD', 'EUR'])[1 + i % 3], 2900, 'founding', false, 'paid', now()
from generate_series(1, public.founding_places_left(false) - 1) i;
do $$ begin
  assert public.founding_places_left(false) = 1, 'one founding place left';
  assert public.founding_places_left(true)::text = current_setting('t.live_left'), 'test payments never use live places';
end $$;

-- Joy starts paying for the last place; while her checkout is open, Kemi can't take it too.
select pg_temp.begin('joy1', 't.w2', 'f3', 'GBP');
select pg_temp.begin('kemi1', 't.w3', 'f4', 'EUR');
do $$ begin
  assert current_setting('t.joy1_tier') = 'founding' and current_setting('t.joy1_amount') = '2900', 'Joy is offered £29';
  assert current_setting('t.kemi1_tier') = 'full' and current_setting('t.kemi1_amount') = '5500', 'Kemi, at the same moment, is offered €55';
  assert public.founding_places_left(false) = 0, 'the open checkout holds the place';
end $$;

-- Joy's checkout expires without payment: nothing unlocks, and the place goes back.
select public.attach_purchase_session(current_setting('t.joy1')::uuid, 'cs_test_joy1');
select public.expire_purchase('cs_test_joy1');
do $$ begin
  assert not public.wedding_paid(current_setting('t.w2')::uuid), 'an expired checkout doesn''t unlock';
  assert public.founding_places_left(false) = 1, 'the place is free again';
end $$;

-- Ade is the 200th paid wedding: charged £29.
select pg_temp.begin('ade', 't.wid', 'f1', 'GBP');
do $$ begin assert current_setting('t.ade_tier') = 'founding' and current_setting('t.ade_amount') = '2900', 'the 200th pays £29'; end $$;
select public.attach_purchase_session(current_setting('t.ade')::uuid, 'cs_test_200');
select pg_temp.expect_error($$select public.complete_purchase('cs_test_200', 4900, 'gbp')$$, 'amount_mismatch', 'the amount must match what was offered');
select pg_temp.expect_error($$select public.complete_purchase('cs_test_200', 2900, 'eur')$$, 'amount_mismatch', 'the currency must match');
select pg_temp.expect_error($$select public.complete_purchase('cs_test_nope', 2900, 'gbp')$$, 'unknown_session', 'unknown checkouts are refused');
do $$ begin assert not public.wedding_paid(current_setting('t.wid')::uuid), 'not paid until Stripe confirms'; end $$;
select public.complete_purchase('cs_test_200', 2900, 'gbp');
select set_config('t.at', (select unlocked_at::text from public.weddings where id = current_setting('t.wid')::uuid), true);
select public.complete_purchase('cs_test_200', 2900, 'gbp');
do $$ begin
  assert public.wedding_paid(current_setting('t.wid')::uuid), 'paid';
  assert (select status from public.purchases where stripe_session_id = 'cs_test_200') = 'paid', 'marked paid';
  assert (select price_tier from public.purchases where stripe_session_id = 'cs_test_200') = 'founding', 'the purchase records the founding price';
  assert (select unlocked_at::text from public.weddings where id = current_setting('t.wid')::uuid) = current_setting('t.at'), 'unlocked once; a repeat changes nothing';
  assert public.founding_places_left(false) = 0, 'all 200 founding places taken';
end $$;
select pg_temp.expect_error($$select * from public.begin_purchase(current_setting('t.wid')::uuid, '00000000-0000-4000-8000-0000000000f1', 'GBP', false)$$, 'already_unlocked', 'a paid wedding can''t pay again');

-- Joy tries again and is the 201st: charged £49. Her bank payment then fails: still not paid.
select pg_temp.begin('joy2', 't.w2', 'f3', 'GBP');
do $$ begin assert current_setting('t.joy2_tier') = 'full' and current_setting('t.joy2_amount') = '4900', 'the 201st pays £49'; end $$;
select public.attach_purchase_session(current_setting('t.joy2')::uuid, 'cs_test_201');
select public.fail_purchase('cs_test_201');
do $$ begin
  assert (select status from public.purchases where stripe_session_id = 'cs_test_201') = 'failed', 'marked failed';
  assert not public.wedding_paid(current_setting('t.w2')::uuid), 'a failed payment doesn''t unlock';
  assert public.wedding_plan(current_setting('t.w2')::uuid) is null, 'only members can see a wedding''s plan';
end $$;

-- A checkout Stripe couldn't open is cancelled; starting again lets go of an earlier hold.
select pg_temp.begin('kemi2', 't.w3', 'f4', 'EUR');
do $$ begin
  assert (select status from public.purchases where id = current_setting('t.kemi1')::uuid) = 'cancelled', 'the earlier hold is let go';
end $$;
select public.cancel_purchase(current_setting('t.kemi2')::uuid);
do $$ begin
  assert (select status from public.purchases where id = current_setting('t.kemi2')::uuid) = 'cancelled', 'cancelled';
  assert not public.wedding_paid(current_setting('t.w3')::uuid), 'a cancelled checkout doesn''t unlock';
end $$;

-- A hold whose expiry message never came lapses after two hours.
update public.purchases set status = 'open', held_until = now() - interval '1 second', paid_at = null
where id = (select id from public.purchases where wedding_id = current_setting('t.fill')::uuid and status = 'paid' limit 1);
do $$ begin assert public.founding_places_left(false) = 1, 'a lapsed hold frees its place'; end $$;

-- The owner sees their purchase and its price; the partner sees the plan, not the billing.
select pg_temp.act_as('ade');
do $$ begin
  assert (select count(*) from public.purchases) = 1, 'the owner sees their purchase';
  assert (select price_tier from public.purchases) = 'founding', 'with the price they paid';
  assert public.wedding_plan(current_setting('t.wid')::uuid) = 'founding', 'plan: full app, founding price';
end $$;
reset role;
select pg_temp.act_as('sam');
do $$ begin
  assert (select count(*) from public.purchases) = 0, 'billing is the owner''s';
  assert public.wedding_plan(current_setting('t.wid')::uuid) = 'founding', 'the partner sees the plan';
end $$;
reset role;

-- Only pounds, dollars and euros.
select pg_temp.expect_error($$select * from public.begin_purchase(current_setting('t.w2')::uuid, '00000000-0000-4000-8000-0000000000f3', 'NGN', false)$$, 'bad_currency', 'only pounds, dollars and euros');

select 'ALL BILLING TESTS PASSED' as result;
rollback;
