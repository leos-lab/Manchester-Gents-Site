import NavBar from '@/components/NavBar';
import { CoverImage, NightSentence } from '@/components/night';
import { authNightWords } from '@/lib/authNight';
import styles from './AuthShell.module.css';

// Sign in, join and the password pages: the night of the moment on the left
// (its cover and its sentence, from lib/authNight.js), the form on the right.
// On a phone the cover becomes a short band above the form.
//
// night  getAuthNight() (or null for the placeholder)
// page   'login' | 'register' | 'password' | 'email': picks the words on the cover
export default function AuthShell({ night = null, page = 'login', children }) {
  const { sentence, sub } = authNightWords(night, page);
  const gold = page !== 'register' && page !== 'email' && night?.phase === 'tonight';
  return (
    <div className={styles.auth}>
      <div className={styles.top}>
        <NavBar />
      </div>
      <section className={styles.left}>
        <CoverImage cover={night?.cover || null} seed={night?.seed ?? page} priority />
        <div className={styles.words}>
          <NightSentence size="page" tone={gold ? 'gold' : 'cream'} className={styles.say}>
            {sentence}
          </NightSentence>
          {sub ? <p className={styles.sub}>{sub}</p> : null}
        </div>
      </section>
      <main className={styles.right}>
        <div className={styles.form}>{children}</div>
      </main>
    </div>
  );
}
