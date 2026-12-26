import TextLink from '@/components/ui/TextLink';
import { PHOTOS_YOU_ADD, photoUseWords } from '@/lib/photoUse';

// What the club may do with the photos someone's adding, and where that's said
// in full: in a new tab, so what they've typed stays.
export default function PhotoUse({ className }) {
  return (
    <p className={className}>
      {photoUseWords}{' '}
      <TextLink href={`/guidelines#${PHOTOS_YOU_ADD}`} target="_blank">
        How we use your photos
      </TextLink>
    </p>
  );
}
