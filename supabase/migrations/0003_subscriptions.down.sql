-- Undoes 0003_subscriptions.sql. Stripe goes on billing whoever is subscribed;
-- cancel those there first. Run 0002_passes.sql again to get passes back.
drop table if exists public.subscriptions;
