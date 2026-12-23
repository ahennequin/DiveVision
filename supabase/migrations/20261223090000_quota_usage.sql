-- One definition of "how much of the quota a User has used", shared by the
-- enforcement in `reserve_photo` and the read route `GET /quota/`, so the two
-- cannot disagree.

create function public.quota_usage(p_user_id uuid)
returns table (photos integer, uploads_today integer)
language sql
stable
set search_path = ''
as $$
    select
        (select count(*) from public.photos where user_id = p_user_id)::integer,
        coalesce(
            (select c.uploads from public.upload_counts c
             where c.user_id = p_user_id
               and c.day = (now() at time zone 'utc')::date),
            0
        )::integer;
$$;

-- Same behaviour as before; only the two counts now come from `quota_usage`.
create or replace function public.reserve_photo(
    p_photo_id uuid,
    p_user_id uuid,
    p_original_path text,
    p_model_name text,
    p_max_photos integer,
    p_max_uploads_per_day integer
) returns text
language plpgsql
set search_path = ''
as $$
declare
    v_day date := (now() at time zone 'utc')::date;
    v_usage record;
begin
    perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

    select * into v_usage from public.quota_usage(p_user_id);

    -- First: waiting for tomorrow does not help a User at the cap.
    if v_usage.photos >= p_max_photos then
        return 'photo_limit_reached';
    end if;

    if v_usage.uploads_today >= p_max_uploads_per_day then
        return 'daily_upload_limit_reached';
    end if;

    insert into public.photos (id, user_id, original_path, model_name, status)
    values (p_photo_id, p_user_id, p_original_path, p_model_name, 'pending');

    insert into public.upload_counts as c (user_id, day, uploads)
    values (p_user_id, v_day, 1)
    on conflict (user_id, day) do update set uploads = c.uploads + 1;

    -- Yesterday's row stays for `release_photo` calls made across midnight.
    delete from public.upload_counts
    where user_id = p_user_id and day < v_day - 1;

    return 'reserved';
end;
$$;

revoke execute on function public.quota_usage(uuid) from public, anon, authenticated;
grant execute on function public.quota_usage(uuid) to service_role;
