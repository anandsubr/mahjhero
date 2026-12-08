/*
 * Pivot batch 4c-1: a new outbox kind, in its own migration because an enum
 * value can't be used in the transaction that adds it.
 *
 * - outbox_kind 'game_recap': "your game recap is ready" -- sent the morning
 *   after a game to the players who were booked in.
 */
alter type public.outbox_kind add value if not exists 'game_recap';
