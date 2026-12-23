import { Redirect } from 'expo-router';

// The website's name for the reports page (/admin/chat-reports): links and
// notifications that use it open the app's Reports screen.
export default function ChatReportsRedirect() {
  return <Redirect href="/home/admin/reports" />;
}
