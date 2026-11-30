import { Cover } from '@/components/night';
import a from './admin.module.css';

// A night's cover as a small thumbnail (lists, "coming up"). A night with no
// cover at all shows a hatched box, so it's easy to spot.
export default function NightThumb({ cover, seed, width = 76, ratio = '16 / 9', className }) {
  if (!cover?.url) {
    const [w, h] = String(ratio).split('/').map((n) => Number(n.trim()));
    return <span className={[a.th, a.thNone, className].filter(Boolean).join(' ')} style={{ width, height: Math.round((width * h) / w) }} aria-hidden="true" />;
  }
  return <Cover size="thumb" cover={cover} seed={seed} className={className} style={{ '--cover-thumb': `${width}px`, '--cover-thumb-ratio': ratio, borderRadius: 3 }} />;
}
