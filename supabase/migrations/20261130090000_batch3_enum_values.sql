/*
 * Pivot batch 3: new enum values, in their own migration because a value
 * can't be used in the transaction that adds it.
 *
 * - member_status 'pending': someone who asked to join through a group link
 *   that requires the host's approval. is_club_member checks status =
 *   'active', so a pending member sees nothing until approved.
 * - outbox_kind 'night_interest': a guest tapped "Want a regular game?".
 * - outbox_kind 'join_request': someone asked to join through the link.
 */
alter type public.member_status add value if not exists 'pending';
alter type public.outbox_kind add value if not exists 'night_interest';
alter type public.outbox_kind add value if not exists 'join_request';
