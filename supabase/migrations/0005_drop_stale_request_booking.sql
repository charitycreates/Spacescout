-- Removes a stale overload of request_booking left from an earlier version.
-- Its argument order differed from the current function, which PostgREST could not reliably choose between.
drop function if exists public.request_booking(uuid, timestamptz, text, integer);
