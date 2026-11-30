import Link from 'next/link';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { navCounts } from '@/lib/adminData';
import { AdminSideNav, AdminTabBar } from './AdminNav';
import styles from './AdminShell.module.css';

// The admin frame: the sidebar on a computer (Overview, Nights, On the door,
// Members, Photos, Messages, Chat reports, Settings, with what's waiting), and
// a bottom bar on a phone (Tonight, Door, Chat, More). Callers check the
// visitor is an admin first.
export default async function AdminShell({ children }) {
  const [session, counts] = await Promise.all([getServerSession(authOptions), navCounts()]);
  const name = session?.user?.preferredName || session?.user?.firstName || session?.user?.name || null;
  return (
    <div className={styles.shell}>
      <aside className={styles.side}>
        <Link href="/admin" className={styles.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/Logo.svg" alt="" width={22} height={26} />
          <span>Manchester Gents</span>
        </Link>
        <nav aria-label="Admin">
          <AdminSideNav counts={counts} />
        </nav>
        <div className={styles.foot}>
          {name ? <span>Signed in as {name}</span> : null}
          <Link href="/">Back to the site</Link>
        </div>
      </aside>
      <main className={styles.main} id="main">
        {children}
      </main>
      <AdminTabBar counts={counts} />
    </div>
  );
}
