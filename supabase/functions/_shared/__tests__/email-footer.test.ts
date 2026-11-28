import { describe, expect, it } from 'vitest';
import { HOST_PROMO, hostPromoUrl, renderShell } from '../email-shell';
import { renderText } from '../email-text';
import { renderMessage } from '../../deliver-notifications/render';
import type { RenderRow } from '../../deliver-notifications/types';

const body = { subject: 'S', headline: 'H', paragraphs: ['p'], cta: null, footerNote: 'note' };

describe('the host-your-own footer (pivot batch 3)', () => {
  it('links to the create flow, tagged with where it came from', () => {
    expect(hostPromoUrl('https://app.example.test/')).toBe(
      'https://app.example.test/nights/new?src=member_email',
    );
    expect(hostPromoUrl('https://app.example.test', 'followup_email')).toBe(
      'https://app.example.test/nights/new?src=followup_email',
    );
  });

  it('is left off unless a link is given', () => {
    expect(renderShell(body, 'Club', 'https://x/settings')).not.toContain('host your own');
    expect(renderText(body, 'Club', 'https://x/settings')).not.toContain('host your own');
  });

  it('ends member notification emails', () => {
    const row = {
      id: 'r', kind: 'event_cancelled', payload: {}, recipient_id: 'u', recipient_name: 'Bob',
      recipient_email: 'bob@example.com', channel: 'email', club_id: 'c', club_name: 'Riverside',
      event_id: 'e', event_title: 'Tuesday night', event_starts_at: '2026-09-08T23:00:00Z',
      club_timezone: 'America/New_York', table_label: null, actor_name: null,
      broadcast_subject: null, broadcast_body: null, created_at: '2026-09-01T10:00:00Z',
    } as unknown as RenderRow;
    const msg = renderMessage(row, 'https://app.example.test');
    expect(msg.html).toContain(HOST_PROMO.replace("'", '&#39;'));
    expect(msg.html).toContain('href="https://app.example.test/nights/new?src=member_email"');
    expect(msg.text.trim().endsWith(`${HOST_PROMO} https://app.example.test/nights/new?src=member_email`)).toBe(true);
  });
});
