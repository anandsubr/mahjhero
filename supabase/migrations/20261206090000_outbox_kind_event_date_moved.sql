/*
 * Pivot batch 4b-2: a new outbox kind, in its own migration because an enum
 * value can't be used in the transaction that adds it.
 *
 * - outbox_kind 'event_date_moved': "the game moved to a new date" -- sent to
 *   the people booked into a game whose date the host moved after a date poll.
 */
alter type public.outbox_kind add value if not exists 'event_date_moved';
