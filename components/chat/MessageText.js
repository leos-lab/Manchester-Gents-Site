import Link from 'next/link';
import { mentionParts } from '@/lib/chatMentions';
import styles from './ChatApp.module.css';

// A message's words: a mention is bold gold (bold navy on your own gold
// bubble), underlined when it's of you, and opens their profile.
export default function MessageText({ message, myId }) {
  return mentionParts(message.body, message.mentions).map((part, i) =>
    part.userId ? (
      <Link
        key={i}
        href={`/members/${encodeURIComponent(part.userId)}`}
        className={`${styles.mention} ${part.userId === myId ? styles.mentionMe : ''}`}
        aria-label={part.userId === myId ? `${part.text}, mentions you` : undefined}
      >
        {part.text}
      </Link>
    ) : (
      part.text
    )
  );
}
