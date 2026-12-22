// How much of a category "Choose a reaction" gives its list to start with
// (app/emoji-picker.js), as rn-emoji-keyboard's `defaultHeight`. For its
// static keyboard that prop sets nothing but this: the share of the window's
// height to fill with emojis at first, 40% unless told. The rest was meant to
// follow as the list neared its end, and on Android it didn't: at 40% the
// smileys stopped at 53 of 145, with nothing further to scroll to.
//
// So this is a height no phone has, enough for every emoji there is even in
// one column on a short window (test/emojiPages.test.mjs). Nothing's left to
// follow. The list still draws only a few rows first and the others after, so
// it isn't all drawn at once.
export const WHOLE_CATEGORY = '100000%';

// Whether to say a search found nothing. Going to another category leaves the
// words in the search field, so it's also a matter of being on the search's
// own page. The library searches from the second letter.
//   pages  the library's `renderList`; open  its `activeCategoryIndex`
export function nothingFound({ phrase, pages, open }) {
  const page = pages[open];
  return phrase.length >= 2 && page?.title === 'search' && page.data.length === 0;
}
