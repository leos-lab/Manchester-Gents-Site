import Link from 'next/link';
import styles from './page.module.css';
import { requireAdminPage } from '@/lib/adminPage';

export const metadata = {
  title: 'Admin | Manchester Gents'
};

export default async function AdminPage() {
  await requireAdminPage();
  return (
    <main className={styles.main}>
      <header className={styles.header}>
        <h1>Admin control room</h1>
        <p>Jump to an admin workspace. Each section lives on its own page for easier upkeep.</p>
      </header>

      <section className={styles.grid}>
        <Link href="/admin/events" className={`${styles.card} glass-panel`}>
          <h2>Events</h2>
          <p>Review drafts, published events, and open event admin workspaces.</p>
          <span className={styles.cardCta}>Go to events →</span>
        </Link>

        <Link href="/admin/create-event" className={`${styles.card} glass-panel`}>
          <h2>Create event</h2>
          <p>Spin up a new experience with schedule, copy, and palette.</p>
          <span className={styles.cardCta}>Create →</span>
        </Link>

        <Link href="/admin/announcements" className={`${styles.card} glass-panel`}>
          <h2>Announcements</h2>
          <p>Push an announcement to all members, those going to an event, or those yet to RSVP.</p>
          <span className={styles.cardCta}>Make an announcement</span>
        </Link>

        <Link href="/admin/photos" className={`${styles.card} glass-panel`}>
          <h2>Photos</h2>
          <p>Feature the best photos from each event, or hide ones that shouldn’t be in the gallery. Edit the home page itself in admin mode, from the home page.</p>
          <span className={styles.cardCta}>Curate photos</span>
        </Link>

        <Link href="/admin/members" className={`${styles.card} glass-panel`}>
          <h2>Members</h2>
          <p>Browse member directory, photo consent, and placeholder profiles.</p>
          <span className={styles.cardCta}>View members →</span>
        </Link>

        <Link href="/admin/security" className={`${styles.card} glass-panel`}>
          <h2>Security</h2>
          <p>Invalidate sessions and manage the coming-soon gate.</p>
          <span className={styles.cardCta}>Open security →</span>
        </Link>

        <Link href="/admin/og-preview" className={`${styles.card} glass-panel`}>
          <h2>OG preview</h2>
          <p>Preview share cards and manage photo gallery OG backgrounds and text.</p>
          <span className={styles.cardCta}>Preview cards →</span>
        </Link>

        <Link href="/admin/rsvp-reminders" className={`${styles.card} glass-panel`}>
          <h2>RSVP reminders</h2>
          <p>See who hasn’t RSVPed for the next event and send them a reminder.</p>
          <span className={styles.cardCta}>Review list →</span>
        </Link>

        <Link href="/admin/chat-reports" className={`${styles.card} glass-panel`}>
          <h2>Chat reports</h2>
          <p>Messages members have reported in event chats and DMs. Remove them, dismiss, or ban someone from chat.</p>
          <span className={styles.cardCta}>Review reports →</span>
        </Link>
      </section>
    </main>
  );
}
