import { Cover } from '@/components/night';

// A night's cover as a small thumbnail (lists, "coming up"). A night with no
// cover shows the same night-time placeholder members see; the words beside
// it say "No cover yet".
export default function NightThumb({ cover, seed, width = 76, ratio = '16 / 9', className }) {
  return (
    <Cover
      size="thumb"
      cover={cover?.url ? cover : null}
      seed={seed}
      className={className}
      style={{ '--cover-thumb': `${width}px`, '--cover-thumb-ratio': ratio, borderRadius: 3 }}
    />
  );
}
