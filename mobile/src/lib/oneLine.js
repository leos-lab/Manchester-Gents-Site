// A one-line text field's style without its line height. The text sizes in
// theme.js have one, but iOS puts a field's words at the foot of the line, so
// they sat below the middle of the box (and below the cursor); Android's font
// padding does much the same. The box keeps at least a fingertip's height.
// Takes a flattened style; no React, so Node can test it (test/oneLine.test.mjs).
export function oneLine(style) {
  if (style?.lineHeight == null) return style;
  const { lineHeight, ...rest } = style;
  return { minHeight: 44, includeFontPadding: false, textAlignVertical: 'center', ...rest };
}
