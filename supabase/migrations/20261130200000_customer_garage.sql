-- A loyalty member's garage: the cars they bring, each with a model and plate.
-- Private like the rest of the account row: service role only, no browser grants.
alter table public.ranna_customer_accounts
  add column vehicles jsonb not null default '[]'::jsonb
  check (jsonb_typeof(vehicles) = 'array' and jsonb_array_length(vehicles) <= 5);
