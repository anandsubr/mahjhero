/*
 * Pivot batch 4b-1: a new outbox kind, in its own migration because an enum
 * value can't be used in the transaction that adds it.
 *
 * - outbox_kind 'host_turn': "it's your turn to host" -- sent to the member
 *   the host rotation is asking to host the next game.
 */
alter type public.outbox_kind add value if not exists 'host_turn';
