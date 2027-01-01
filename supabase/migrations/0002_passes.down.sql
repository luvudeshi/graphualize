-- Undoes 0002_passes.sql. This destroys the record of every purchase; the
-- payments themselves stay in Stripe.
drop function if exists public.grant_pass(uuid, text, integer, text, text, integer, text, boolean);
drop table if exists public.passes;
