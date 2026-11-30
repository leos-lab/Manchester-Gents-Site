import { Cover, CoverAside, FaceStack, NightActions, NightSentence } from '@/components/night';
import LinkButton from '@/components/ui/LinkButton';

// The cover at the top of the home page and What's on: the night's picture,
// the sentence for this moment, its buttons and the aside.
// moment  from nightMoment(); cover from lib/covers.js; top: the nav.
// before  anything to show above the sentence (admin edit buttons)
export default function MomentCover({ moment, cover, seed, top, before = null, style, className }) {
  const aside = moment.aside ? (
    <CoverAside
      faces={moment.aside.stack?.length ? <FaceStack people={moment.aside.stack} /> : null}
      title={moment.aside.title}
    >
      {moment.aside.text}
    </CoverAside>
  ) : null;
  return (
    <Cover cover={cover} seed={seed} top={top} aside={aside} style={{ zIndex: 2, ...style }} className={className}>
      {before}
      <NightSentence tone={moment.tone} sub={moment.sub}>
        {moment.sentence}
      </NightSentence>
      {moment.actions.length ? (
        <NightActions>
          {moment.actions.map((action) => (
            <LinkButton key={action.label} href={action.href} variant={action.variant} download={action.download}>
              {action.label}
            </LinkButton>
          ))}
        </NightActions>
      ) : null}
    </Cover>
  );
}
