import Avatar from '@/components/ui/Avatar';
import SupporterBadge from './SupporterBadge';
import styles from './support.module.css';

// You, as other members see you, with or without the badge.
//   children  the line under the name
export default function BadgePreview({ name, avatarUrl, badge = true, children }) {
  return (
    <div className={styles.person}>
      <Avatar shape="portrait" src={avatarUrl} name={name} className={styles.face} />
      <div className={styles.words}>
        <div className={styles.who}>
          <span className={styles.name}>{name}</span> {badge ? <SupporterBadge withWord /> : null}
        </div>
        <p>{children}</p>
      </div>
    </div>
  );
}
