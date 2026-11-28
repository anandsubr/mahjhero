/*
 * Pivot batch 4a: the weekly puzzle ("Tonight's warm-up").
 *
 * An admin writes puzzles (same path as greetings: profiles.is_admin, direct
 * table writes under RLS). Nobody else reads the table: the answer must stay
 * hidden until the game starts, so every read goes through
 * puzzle_for_event, which picks the newest puzzle published on or before
 * the game's date and leaves the answer out until starts_at.
 *
 *   warm_up_for_event(event)  signed-in members of the game's group
 *   night_warm_up(token)      service role, for the public Mahj Night page
 *   event_warm_up(event)      service role, for the reminder email
 *
 * Groups can switch it off (clubs.puzzle_enabled); Mahj Nights always show it.
 */

alter table public.clubs
  add column puzzle_enabled boolean not null default true;

create table public.puzzles (
  id          uuid primary key default gen_random_uuid(),
  -- Tile codes, e.g. 1B..9B (bams), 1C..9C (craks), 1D..9D (dots), N E S W
  -- (winds), RD GD WD (dragons; WD is the soap), F (flower), J (joker).
  tiles       text[] not null
    constraint puzzles_tiles_count check (cardinality(tiles) between 1 and 14)
    constraint puzzles_tiles_codes check (
      array_to_string(tiles, ',') ~ '^([1-9][BCD]|[NESW]|[RGW]D|F|J)(,([1-9][BCD]|[NESW]|[RGW]D|F|J))*$'),
  question    text not null
    constraint puzzles_question_length check (length(trim(question)) between 1 and 300),
  options     text[] not null
    constraint puzzles_options_count check (cardinality(options) between 2 and 4),
  answer      smallint not null,
  explanation text not null default ''
    constraint puzzles_explanation_length check (length(explanation) <= 1000),
  author      text not null default ''
    constraint puzzles_author_length check (length(author) <= 80),
  publish_on  date not null,
  created_at  timestamptz not null default now(),
  constraint puzzles_answer_in_range check (answer >= 0 and answer < cardinality(options))
);
create index puzzles_publish_on on public.puzzles (publish_on desc);

alter table public.puzzles enable row level security;
revoke all on public.puzzles from public, anon, authenticated;
grant select, insert, update, delete on public.puzzles to authenticated;

-- Admins only, reads included: a member reading the table would see answers.
create policy puzzles_admin_all on public.puzzles
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));

/*
 * The warm-up for one game: the newest puzzle published on or before the
 * game's date (in its group's timezone), or null when there is none or the
 * group switched it off. `revealed` is true from the game's start; only
 * then do `answer` and `explanation` come back.
 */
create function public.puzzle_for_event(target_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'id', p.id,
           'tiles', to_jsonb(p.tiles),
           'question', p.question,
           'options', to_jsonb(p.options),
           'author', p.author,
           'publish_on', p.publish_on,
           'revealed', now() >= e.starts_at)
         || case when now() >= e.starts_at
              then jsonb_build_object('answer', p.answer, 'explanation', p.explanation)
              else '{}'::jsonb end
    from public.events e
    join public.clubs c on c.id = e.club_id
    join lateral (
      select * from public.puzzles pz
       where pz.publish_on <= (e.starts_at at time zone c.timezone)::date
       order by pz.publish_on desc, pz.created_at desc
       limit 1
    ) p on true
   where e.id = target_event
     and e.status <> 'cancelled'
     and (c.kind = 'event' or c.puzzle_enabled);
$$;
revoke execute on function public.puzzle_for_event(uuid) from public, anon, authenticated;

create function public.warm_up_for_event(target_event uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  target_club uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select club_id into target_club from public.events where id = target_event;
  if target_club is null or not public.is_club_member(target_club) then
    return null;
  end if;
  return public.puzzle_for_event(target_event);
end;
$$;
revoke execute on function public.warm_up_for_event(uuid) from public, anon;
grant execute on function public.warm_up_for_event(uuid) to authenticated;

create function public.night_warm_up(token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.puzzle_for_event(n.event_id) from public.night_by_token(token) n;
$$;
revoke execute on function public.night_warm_up(text) from public, anon, authenticated;
grant execute on function public.night_warm_up(text) to service_role;

create function public.event_warm_up(target_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.puzzle_for_event(target_event);
$$;
revoke execute on function public.event_warm_up(uuid) from public, anon, authenticated;
grant execute on function public.event_warm_up(uuid) to service_role;

create function public.set_club_puzzle_enabled(target_club uuid, enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_club_organizer(target_club);
  update public.clubs set puzzle_enabled = coalesce(enabled, true) where id = target_club;
end;
$$;
revoke execute on function public.set_club_puzzle_enabled(uuid, boolean) from public, anon;
grant execute on function public.set_club_puzzle_enabled(uuid, boolean) to authenticated;
