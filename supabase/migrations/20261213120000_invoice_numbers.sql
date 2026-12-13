-- Invoice numbers (user test, 1 December 2026): every invoice has a printed number, and it's the one
-- thing a supplier asks for ("which invoice?"). Scanning reads it; the couple can type or correct it
-- on any payment. Free-text as printed (letters, digits, slashes), searchable on the Payments page.
alter table public.payments
  add column invoice_number text check (invoice_number is null or char_length(invoice_number) between 1 and 60);
grant update (invoice_number) on public.payments to authenticated;
create index payments_invoice_number on public.payments (wedding_id, lower(invoice_number)) where invoice_number is not null;
