import { hostPromoUrl, renderShell } from '../_shared/email-shell.ts';
import { emailTheme } from '../_shared/email-theme.ts';
import { bodyFor } from './templates/bodies.ts';
import { assertCleanAddress, renderText, sanitizeSubject } from '../_shared/email-text.ts';
import type { Message, RenderRow } from './types.ts';
import type { EmailWarmUp } from './warm-up.ts';

export function renderMessage(
  row: RenderRow,
  appUrl: string,
  extra: { warmUp?: EmailWarmUp | null; themeId?: string | null } = {},
): Message {
  const body = bodyFor(row, appUrl, extra);
  // Absolute https, always. Email clients do not follow the mahjhero://
  // scheme, so every link in every template resolves against appUrl.
  const settingsUrl = `${appUrl}/notifications`;
  return {
    to: assertCleanAddress(row.recipient_email),
    subject: sanitizeSubject(body.subject),
    html: renderShell(body, row.club_name, settingsUrl, hostPromoUrl(appUrl), emailTheme(extra.themeId, appUrl)),
    text: renderText(body, row.club_name, settingsUrl, hostPromoUrl(appUrl)),
  };
}
