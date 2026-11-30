// "Tonight + the cover" building blocks (documentation/REDESIGN-PLAN.md).
// Server-component friendly: none of these use state or effects.
export { default as Cover, CoverAside } from './Cover';
export { default as CoverImage, placeholderVariant } from './CoverImage';
export { default as NightSentence } from './NightSentence';
export { default as Faces, FaceStack } from './Faces';
export { default as Timeline } from './Timeline';
export { default as NightStrip, NightStrips } from './NightStrip';
export { default as CoverShelf, shelfTitleLines } from './CoverShelf';
export { default as NightButton, NightActions, nightButtonClass } from './NightButton';
export { default as NightBand, NightPanel } from './NightBand';
