import { DEPTH, SCENES, STAND_INS, facesFor } from '@/lib/storyScenes';
import styles from './story.module.css';

const NIGHT_LIGHTS = 9;

const Icon = ({ children }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
    {children}
  </svg>
);

const Picture = ({ src, className }) => (
  // Pinstripe serves sized images; Workers has no image optimiser.
  // eslint-disable-next-line @next/next/no-img-element
  <img src={src} alt="" className={className} draggable={false} onError={(event) => (event.currentTarget.style.visibility = 'hidden')} />
);

// What's inside light `n` on each slide that puts something there: { scene: element }.
function insideOf(n, { firstName, initial, night, met, photos, referencePhoto }) {
  const next = night || STAND_INS.night(firstName);
  const inside = {};
  if (n === 0) {
    inside.age = <div className={styles.letter}>18+</div>;
    inside.night = (
      <div className={styles.nightCard}>
        <p className={styles.say}>{next.sentence}</p>
        <p>{next.sub}</p>
      </div>
    );
    inside.chat = (
      <div className={styles.bubble}>
        <p>
          <b>Bertie</b>
          <br />
          First one for me. Anyone about early?
        </p>
      </div>
    );
    inside.people = <div className={styles.face} style={{ '--f': 8 }}>You</div>;
    inside.photo = (
      <div className={styles.letter}>
        {initial}
        {referencePhoto ? <Picture src={referencePhoto} className={styles.fills} /> : null}
      </div>
    );
    inside.initial = <div className={styles.letter}>{initial}</div>;
  }
  if (n >= 1 && n <= 5) inside.night = <div className={styles.face} style={{ '--f': n === 5 ? 4.4 : 5 }}>{STAND_INS.going[n - 1]}</div>;
  if (n === 6) inside.night = <div className={styles.pill}>You’re going</div>;
  if (n === 1 || n === 3 || n === 6) inside.chat = <div className={styles.face} style={{ '--f': 4.6 }}>{{ 1: 'B', 3: 'S', 6: 'J' }[n]}</div>;
  if (n === 2) {
    inside.chat = (
      <div className={`${styles.bubble} ${styles.mine}`}>
        <p>I’ll be there from seven, come say hi</p>
      </div>
    );
  }
  if (n === 4) {
    inside.chat = (
      <div className={styles.bubble}>
        <p>
          <b>Sam</b>
          <br />
          Same here, I’ll save us a table
        </p>
      </div>
    );
  }
  if (n === 5) {
    inside.chat = (
      <div className={styles.dots}>
        <i />
        <i />
        <i />
      </div>
    );
    inside.photos = (
      <div className={styles.icon}>
        <Icon>
          <path d="M12 4v11m-5-5 5 5 5-5M5 20h14" />
        </Icon>
      </div>
    );
  }
  if (n < 5) inside.photos = <div className={`${styles.shot} ${styles[`shot${n}`]}`}>{photos[n] ? <Picture src={photos[n]} className={styles.fills} /> : null}</div>;
  if (n >= 1) {
    const person = facesFor(met)[n - 1];
    if (person) {
      inside.people = (
        <div className={styles.face} style={{ '--f': SCENES.people[n].w / 3 }}>
          {person.initial}
          {person.avatarUrl ? <Picture src={person.avatarUrl} className={styles.fills} /> : null}
        </div>
      );
    }
  }
  if (n === 1) {
    inside.app = (
      <div className={styles.screen}>
        <p className={styles.say}>Tonight at The Lodge, from seven.</p>
        <p>Twenty-three are going.</p>
      </div>
    );
    inside.initial = (
      <div className={styles.icon}>
        <Icon>
          <path d="M3 8h4l2-3h6l2 3h4v11H3z" />
          <circle cx="12" cy="13" r="3.4" />
        </Icon>
      </div>
    );
  }
  if (n === 2) {
    inside.app = (
      <div className={styles.tabs}>
        <b>Home</b>
        <span>What’s on</span>
        <span>Chats</span>
      </div>
    );
  }
  if (n === 3) {
    inside.app = (
      <div className={styles.phoneNote}>
        <p>
          <b>Sam in Winter Social</b>
          <br />
          Table by the window, come and find us
        </p>
      </div>
    );
  }
  return inside;
}

// The story's picture: the same nine lights throughout, moved and reshaped by
// CSS as `scene` changes (lib/storyScenes.js), each with what it holds on that
// slide. Decoration: the words beside it say it all.
//   mine   lib/whatsNew.js, and `referencePhoto`
export default function Lights({ scene, mine }) {
  return (
    <div className={styles.stage} data-scene={scene}>
      {Array.from({ length: NIGHT_LIGHTS }, (_, n) => {
        const place = SCENES[scene][n];
        return (
          <div
            key={n}
            className={styles.light}
            style={{
              '--i': n,
              '--x': place.x,
              '--y': place.y,
              '--w': place.w,
              '--h': place.h,
              '--r': place.r ? `${place.r}cqw` : '50%',
              '--c': place.c,
              '--o': place.o ?? 1,
              '--b': place.soft ? '3px' : '0px',
              zIndex: DEPTH[scene]?.[n] ?? 1
            }}
          >
            {Object.entries(insideOf(n, mine)).map(([on, content]) => (
              <div key={on} className={on === scene ? `${styles.in} ${styles.on}` : styles.in}>
                {content}
              </div>
            ))}
          </div>
        );
      })}
      <div className={scene === 'support' ? `${styles.emblem} ${styles.on}` : styles.emblem}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/Logo.svg" alt="" draggable={false} />
      </div>
    </div>
  );
}
