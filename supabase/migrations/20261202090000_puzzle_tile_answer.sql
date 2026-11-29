/*
 * The weekly puzzle: the tiles are the answer (follow-up to
 * 20261201090000_weekly_puzzle.sql).
 *
 * A player answers by tapping one of the puzzle's tiles, so the written
 * options go: `answer` is now a 0-based index into `tiles`. When a code
 * repeats (2B 2B), every tile with the same code as tiles[answer] counts as
 * right; the app checks that, not the database. Puzzles also get an
 * optional short `title` ("First Charleston").
 *
 * puzzle_for_event returns `title` in place of `options`; the rest is as
 * before (answer and explanation only once the game has started).
 */

-- The only rows are one throwaway sample on dev, written against the old
-- shape (an answer that indexes options, not tiles). Clear them rather than
-- guess a tile for each; the sample gets re-entered by hand.
delete from public.puzzles;

alter table public.puzzles
  drop constraint puzzles_answer_in_range,
  drop column options;

alter table public.puzzles
  add column title text not null default ''
    constraint puzzles_title_length check (length(title) <= 40),
  add constraint puzzles_answer_is_a_tile check (answer >= 0 and answer < cardinality(tiles));

create or replace function public.puzzle_for_event(target_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'id', p.id,
           'title', p.title,
           'tiles', to_jsonb(p.tiles),
           'question', p.question,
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
