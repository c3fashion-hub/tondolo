-- Free core, paid edge: a free wedding plans without limits but the server refuses every paid-edge
-- action until Stripe confirms a purchase; then everything opens. Also the Tondolo promise window.
-- Rolls back; ends with ALL PLAN TESTS PASSED.
begin;

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ade@example.test'),
  ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sam@example.test'),
  ('00000000-0000-4000-8000-0000000000e3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'magali@example.test');

create function pg_temp.act_as(who text) returns void language plpgsql as $$
declare ids jsonb := '{"ade":"e1","sam":"e2","magali":"e3"}';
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

-- A free wedding: the couple, signed in.
select pg_temp.act_as('ade');
select set_config('t.wid', public.create_wedding('GBP', '2027-06-26', 'Porto, Portugal', 'Ade & Sam', 5800000, true, 'Ade')::text, true);
select set_config('t.sam', public.invite_member(current_setting('t.wid')::uuid, 'partner', 'Sam', 'sam@example.test'), true);
reset role;
select pg_temp.act_as('sam'); select public.accept_invite(current_setting('t.sam')); reset role;

-- Free core: unlimited suppliers and payments, in any currency, paid ones locked at the day's rate.
select pg_temp.act_as('ade');
insert into public.payments (wedding_id, title, amount_minor, currency, due_on, supplier_id)
select current_setting('t.wid')::uuid, 'Payment ' || i, 10000 * i, (array['GBP', 'EUR', 'USD'])[1 + i % 3], (current_date + 30 + i)::date,
       public.ensure_supplier(current_setting('t.wid')::uuid, 'Supplier ' || i)
from generate_series(1, 12) i;
insert into public.payments (wedding_id, title, amount_minor, currency, is_estimate) values (current_setting('t.wid')::uuid, 'Flights (estimate)', 90000, 'GBP', true);
update public.payments set is_estimate = false where title = 'Flights (estimate)';
reset role;
select pg_temp.act_as('sam');
insert into public.budgets (wedding_id, category, amount_minor) values (current_setting('t.wid')::uuid, 'Venue', 1500000);
do $$ begin
  assert (select count(*) from public.payments where wedding_id = current_setting('t.wid')::uuid and not is_estimate) = 13, 'no limit on payments';
  assert (select count(*) from public.suppliers where wedding_id = current_setting('t.wid')::uuid) = 12, 'no limit on suppliers';
  assert not public.wedding_paid(current_setting('t.wid')::uuid), 'not paid';
  assert public.wedding_plan(current_setting('t.wid')::uuid) = 'free', 'plan: free';
  assert not public.promise_open(current_setting('t.wid')::uuid, current_date), 'no promise on a free wedding';
end $$;
reset role;

-- The paid edge is refused by the server, not just hidden in the app.
select pg_temp.act_as('ade');
select pg_temp.expect_error($$select public.invite_member(current_setting('t.wid')::uuid, 'planner', 'Magali', 'magali@example.test')$$, 'locked', 'sharing with a planner');
select pg_temp.expect_error($$select public.invite_member(current_setting('t.wid')::uuid, 'family', 'Mum', 'mum@example.test', 'GBP')$$, 'locked', 'sharing with family');
select set_config('t.doc', gen_random_uuid()::text, true);
insert into public.documents (id, wedding_id, file_path, file_name, mime, size_bytes)
values (current_setting('t.doc')::uuid, current_setting('t.wid')::uuid, current_setting('t.wid') || '/' || current_setting('t.doc') || '/quote.pdf', 'quote.pdf', 'application/pdf', 1000);
do $$ begin assert public.document_reads_left(current_setting('t.wid')::uuid) = 0, 'no scans while free'; end $$;
select pg_temp.expect_error($$select public.claim_document_read(current_setting('t.wid')::uuid, current_setting('t.doc')::uuid, 'scan')$$, 'locked', 'scanning a quote');
select pg_temp.expect_error($$select public.claim_document_read(current_setting('t.wid')::uuid, current_setting('t.doc')::uuid, 'contract_check')$$, 'locked', 'a contract check');
select pg_temp.expect_error($$select public.claim_ai_use(current_setting('t.wid')::uuid, 'note')$$, 'locked', 'a voice note');
select pg_temp.expect_error($$select public.claim_ai_use(current_setting('t.wid')::uuid, 'question')$$, 'locked', 'a question');
select pg_temp.expect_error($$insert into public.contract_checks (wedding_id, supplier_id, clauses) values (current_setting('t.wid')::uuid, public.ensure_supplier(current_setting('t.wid')::uuid, 'Supplier 1'), '{}')$$, '42501', 'saving a contract check');
select pg_temp.expect_error($$insert into public.booking_confirmations (wedding_id, supplier_id) values (current_setting('t.wid')::uuid, public.ensure_supplier(current_setting('t.wid')::uuid, 'Supplier 1'))$$, '42501', 'the Kit''s booking message');
select pg_temp.expect_error($$update public.payments set handover_time = '14:00', handover_by = 'Sam' where title = 'Payment 1'$$, 'locked', 'the cash plan for the day');
update public.payments set handover_time = null where title = 'Payment 1'; -- clearing is always fine
select pg_temp.expect_error($$select public.record_promise_claim(current_setting('t.wid')::uuid, auth.uid(), 'Please', current_date)$$, '42501', 'the app can''t record a claim');
reset role;
select pg_temp.expect_error($$select public.record_promise_claim(current_setting('t.wid')::uuid, '00000000-0000-4000-8000-0000000000e1', 'Please', current_date)$$, 'promise_closed', 'no claim on a free wedding');

-- Stripe confirms a purchase (as the webhook does): the whole edge opens.
select set_config('t.p', (select purchase_id::text from public.begin_purchase(current_setting('t.wid')::uuid, '00000000-0000-4000-8000-0000000000e1', 'GBP', false)), true);
do $$ begin assert not public.wedding_paid(current_setting('t.wid')::uuid), 'starting a checkout unlocks nothing'; end $$;
select public.attach_purchase_session(current_setting('t.p')::uuid, 'cs_test_plan');
select public.complete_purchase('cs_test_plan', (select amount_minor from public.purchases where id = current_setting('t.p')::uuid), 'gbp');

select pg_temp.act_as('ade');
select set_config('t.magali', public.invite_member(current_setting('t.wid')::uuid, 'planner', 'Magali', 'magali@example.test'), true);
select public.invite_member(current_setting('t.wid')::uuid, 'family', 'Mum', 'mum@example.test', 'GBP');
select public.claim_document_read(current_setting('t.wid')::uuid, current_setting('t.doc')::uuid, 'scan');
select public.claim_ai_use(current_setting('t.wid')::uuid, 'note');
insert into public.contract_checks (wedding_id, supplier_id, clauses) values (current_setting('t.wid')::uuid, public.ensure_supplier(current_setting('t.wid')::uuid, 'Supplier 1'), '{}');
insert into public.booking_confirmations (wedding_id, supplier_id) values (current_setting('t.wid')::uuid, public.ensure_supplier(current_setting('t.wid')::uuid, 'Supplier 1'));
update public.payments set handover_time = '14:00', handover_by = 'Sam' where title = 'Payment 1';
do $$ begin
  assert public.wedding_paid(current_setting('t.wid')::uuid), 'paid';
  assert public.wedding_plan(current_setting('t.wid')::uuid) in ('founding', 'full'), 'plan: full app';
  assert public.document_reads_left(current_setting('t.wid')::uuid) = 99, '100 scans, one used';
end $$;
reset role;
select pg_temp.act_as('magali'); select public.accept_invite(current_setting('t.magali')); reset role;

-- The promise: open from the purchase until 30 days after the wedding (26 June 2027), owner only.
do $$ begin
  assert public.promise_open(current_setting('t.wid')::uuid, current_date), 'open after paying';
  assert public.promise_open(current_setting('t.wid')::uuid, '2027-07-26'), 'open on the 30th day after the wedding';
  assert not public.promise_open(current_setting('t.wid')::uuid, '2027-07-27'), 'closed on the 31st';
end $$;
select pg_temp.expect_error($$select public.record_promise_claim(current_setting('t.wid')::uuid, '00000000-0000-4000-8000-0000000000e2', 'Please', current_date)$$, 'not_owner', 'the partner can''t claim');
select pg_temp.expect_error($$select public.record_promise_claim(current_setting('t.wid')::uuid, '00000000-0000-4000-8000-0000000000e1', 'Please', '2027-07-27')$$, 'promise_closed', 'too late');
select pg_temp.expect_error($$select public.record_promise_claim(current_setting('t.wid')::uuid, '00000000-0000-4000-8000-0000000000e1', '   ', current_date)$$, 'empty', 'a claim needs words');
select set_config('t.claim', public.record_promise_claim(current_setting('t.wid')::uuid, '00000000-0000-4000-8000-0000000000e1', 'It didn''t save us enough.', current_date)::text, true);
update public.promise_claims set emailed_at = now() where id = current_setting('t.claim')::uuid;
select pg_temp.expect_error($$select public.record_promise_claim(current_setting('t.wid')::uuid, '00000000-0000-4000-8000-0000000000e1', 'Again', current_date)$$, 'already_claimed', 'one claim a day');
do $$ begin
  assert (select purchase_id::text from public.promise_claims where id = current_setting('t.claim')::uuid) = current_setting('t.p'), 'the claim names the purchase';
  assert (select status from public.purchases where id = current_setting('t.p')::uuid) = 'paid', 'a claim refunds nothing';
end $$;
select pg_temp.act_as('sam');
do $$ begin assert (select count(*) from public.promise_claims) = 0, 'claims are the owner''s'; end $$;
reset role;
select pg_temp.act_as('ade');
do $$ begin assert (select count(*) from public.promise_claims) = 1, 'the owner sees their claim'; end $$;
reset role;

select 'ALL PLAN TESTS PASSED' as result;
rollback;
