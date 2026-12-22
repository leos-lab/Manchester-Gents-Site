// Admin-only colour tokens that src/theme.js doesn't have yet. Each is a tint
// of the theme's own palette (gold #ffd460, cream #f7f4ed, danger #ff6b6b).
// Move them into src/theme.js when the theme is next extended.
export const adminColors = {
  // A gold wash behind a selected or highlighted row.
  goldWash: 'rgba(255, 212, 96, 0.14)',
  // The crop frame that isn't being set in the cover picker.
  cropIdle: 'rgba(247, 244, 237, 0.55)',
  // Behind a destructive control.
  dangerWash: 'rgba(255, 107, 107, 0.14)'
};
