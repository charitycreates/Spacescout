-- Row policies on spaces, categories and owners call is_admin() and is_owner_of().
-- Anonymous visitors must be able to run these two boolean helpers, otherwise public browsing fails.
-- Both return false for anonymous callers, so this grants no data access.
grant execute on function public.is_admin() to anon;
grant execute on function public.is_owner_of(uuid) to anon;
