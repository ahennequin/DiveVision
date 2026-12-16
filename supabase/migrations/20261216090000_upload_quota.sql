-- Per-User quota on POST /photos/: a cap on stored photos and a limit on
-- uploads per UTC day.
--
-- The daily count has its own table because deleting a photo frees room under
-- the cap but must not give the upload back: counted from `photos`, deleting
-- and re-uploading would make enhancement work unlimited. Backend-only, like
-- every write: no client policies or grants.

create table public.upload_counts (
    user_id uuid not null references auth.users (id) on delete cascade,
    day date not null,
    uploads integer not null check (uploads >= 0),
    primary key (user_id, day)
);

alter table public.upload_counts enable row level security;
revoke all on public.upload_counts from anon, authenticated;

-- Insert a `pending` photos row if both limits allow it. The per-user advisory
-- lock is held until commit, so concurrent uploads cannot both take the last
-- slot. Returns 'reserved', 'photo_limit_reached' or
-- 'daily_upload_limit_reached'.
create function public.reserve_photo(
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
begin
    perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

    -- First: waiting for tomorrow does not help a User at the cap.
    if (select count(*) from public.photos where user_id = p_user_id)
        >= p_max_photos then
        return 'photo_limit_reached';
    end if;

    if coalesce(
        (select uploads from public.upload_counts
         where user_id = p_user_id and day = v_day),
        0
    ) >= p_max_uploads_per_day then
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

-- Undo a reservation whose upload failed on our side: drop the row and give
-- the day's upload back.
create function public.release_photo(p_photo_id uuid) returns void
language plpgsql
set search_path = ''
as $$
declare
    v_user_id uuid;
    v_created_at timestamptz;
begin
    delete from public.photos where id = p_photo_id
    returning user_id, created_at into v_user_id, v_created_at;

    if found then
        update public.upload_counts set uploads = uploads - 1
        where user_id = v_user_id
          and day = (v_created_at at time zone 'utc')::date
          and uploads > 0;
    end if;
end;
$$;

revoke execute on function
    public.reserve_photo(uuid, uuid, text, text, integer, integer),
    public.release_photo(uuid)
from public, anon, authenticated;
grant execute on function
    public.reserve_photo(uuid, uuid, text, text, integer, integer),
    public.release_photo(uuid)
to service_role;
