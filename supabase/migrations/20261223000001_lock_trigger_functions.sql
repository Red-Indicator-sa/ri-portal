-- Trigger functions are only meant to run as triggers; keep them off the API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.sync_profile_from_auth() from public, anon, authenticated;
revoke execute on function public.protect_profile_columns() from public, anon, authenticated;
revoke execute on function public.log_client_change() from public, anon, authenticated;
revoke execute on function public.log_member_change() from public, anon, authenticated;
