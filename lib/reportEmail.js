// Every report is also emailed to the club, as well as the notification on
// admins' phones. Member, photo and group reports come from app/api/v1/reports;
// chat messages from the chat server, through app/api/internal/report-email.
import { isTestMember } from './adminAlerts';
import { sendReportEmail } from './email';

// Never throws: the report is already saved, and mustn't fail because of this.
// Reports from the test members (User.isTest) email nobody.
export async function emailReport({ what, reason = null, locked = false, hidden = null, from }) {
  try {
    if (await isTestMember(from)) return;
    await sendReportEmail({ what, reason, locked, hidden });
  } catch (error) {
    console.error('Report email failed', error?.message || error);
  }
}
