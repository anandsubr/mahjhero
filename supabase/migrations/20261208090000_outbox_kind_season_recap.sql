/*
 * Pivot batch 4c-2: a new outbox kind, in its own migration because an enum
 * value can't be used in the transaction that adds it.
 *
 * - outbox_kind 'season_recap': "your fall recap" (or winter, spring,
 *   summer, or "your year of mahj") -- sent at 9am local on each season
 *   boundary and on April 1 to every active member of a group that played.
 *   Unlike game_recap, these rows are emailed.
 */
alter type public.outbox_kind add value if not exists 'season_recap';
