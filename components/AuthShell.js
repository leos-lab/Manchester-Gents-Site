import styles from './AuthShell.module.css';

// Split layout for the login, register and password pages: an event cover
// photo with a big gold heading on the left, the form on the right. On phones
// the photo is dropped and the heading sits above the form.
export default function AuthShell({ title, photo, children }) {
  return (
    <main className={styles.split}>
      <div className={styles.left}>
        <div className={styles.photo} aria-hidden="true">
          {photo?.src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photo.src}
              alt=""
              decoding="async"
              fetchPriority="high"
              style={photo.focus ? { objectPosition: `${photo.focus.x}% ${photo.focus.y}%` } : undefined}
            />
          ) : (
            <div className={styles.cloth} />
          )}
        </div>
        <h1 className={`heading-font ${styles.title}`}>{title}</h1>
      </div>
      <div className={styles.right}>
        <div className={styles.rightInner}>{children}</div>
      </div>
    </main>
  );
}
