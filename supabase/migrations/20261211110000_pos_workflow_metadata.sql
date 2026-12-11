alter table public.invoices
  add column if not exists payment_tenders jsonb not null default '[]'::jsonb,
  add column if not exists order_type text,
  add column if not exists token_number integer,
  add column if not exists kot_status text;

alter table public.invoices
  drop constraint if exists invoices_payment_mode_check,
  add constraint invoices_payment_mode_check
    check (payment_mode in ('cash', 'upi', 'khata', 'split'));

alter table public.invoices
  drop constraint if exists invoices_order_type_check,
  add constraint invoices_order_type_check
    check (order_type is null or order_type in ('counter', 'takeaway', 'dine-in'));

alter table public.invoices
  drop constraint if exists invoices_kot_status_check,
  add constraint invoices_kot_status_check
    check (kot_status is null or kot_status in ('pending', 'preparing', 'ready'));

alter table public.products
  add column if not exists expiry_date date,
  add column if not exists loyalty_points integer not null default 0;

alter table public.customers
  add column if not exists loyalty_points integer not null default 0,
  add column if not exists stamp_count integer not null default 0;
