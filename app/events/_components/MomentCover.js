import { Cover, CoverAside, FaceStack, NightSentence } from '@/components/night';
import Button, { ButtonRow } from '@/components/ui/Button';

// The cover at the top of the home page and What's on: the night's picture,
// name and one-liner, its details for this moment, the buttons and the aside.
// moment  from nightMoment(); cover from lib/covers.js; top: the nav.
// before  anything to show above the name (admin edit buttons)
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
      <NightSentence tone={moment.tone} tagline={moment.tagline} sub={moment.sub}>
        {moment.title}
      </NightSentence>
      {moment.actions.length ? (
        <ButtonRow>
          {moment.actions.map((action) => (
            <Button key={action.label} href={action.href} variant={action.variant} download={action.download}>
              {action.label}
            </Button>
          ))}
        </ButtonRow>
      ) : null}
    </Cover>
  );
}
