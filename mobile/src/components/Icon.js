import { SymbolView } from 'expo-symbols';

// SF Symbols on iOS; the nearest Material Symbol on Android. Every SF Symbol
// the app uses needs an entry here, or it's blank on Android.
export const MATERIAL = {
  'arrow.up': 'arrow_upward',
  'arrow.clockwise': 'refresh',
  'arrowshape.turn.up.left': 'reply',
  'arrowshape.turn.up.left.fill': 'reply',
  at: 'alternate_email',
  bell: 'notifications',
  'bell.badge': 'notifications_active',
  'bell.slash': 'notifications_off',
  'bell.slash.fill': 'notifications_off',
  'bubble.left.and.bubble.right': 'forum',
  'bubble.left.and.exclamationmark.bubble.right': 'chat_error',
  calendar: 'calendar_today',
  camera: 'photo_camera',
  checkmark: 'check',
  'checkmark.bubble': 'mark_chat_read',
  'checkmark.circle': 'check_circle',
  'checkmark.circle.fill': 'check_circle',
  'checkmark.seal': 'verified',
  'checkmark.seal.fill': 'verified',
  'chevron.down': 'keyboard_arrow_down',
  'chevron.right': 'chevron_right',
  clock: 'schedule',
  'doc.on.doc': 'content_copy',
  'face.smiling': 'add_reaction',
  envelope: 'mail',
  eye: 'visibility',
  'exclamationmark.triangle': 'warning',
  'eye.slash': 'visibility_off',
  flag: 'flag',
  'flag.fill': 'flag',
  'hand.wave': 'waving_hand',
  'house.fill': 'home',
  'info.circle': 'info',
  key: 'key',
  link: 'link',
  lock: 'lock',
  magnifyingglass: 'search',
  'lock.shield': 'admin_panel_settings',
  'mappin.and.ellipse': 'location_on',
  'mappin.circle.fill': 'location_on',
  megaphone: 'campaign',
  'megaphone.fill': 'campaign',
  'pause.fill': 'pause',
  pencil: 'edit',
  'person.2': 'group',
  'person.2.fill': 'group',
  'person.3.fill': 'groups',
  'person.badge.plus': 'person_add',
  'person.crop.circle': 'account_circle',
  'person.crop.circle.badge.exclamationmark': 'no_accounts',
  phone: 'call',
  'photo.on.rectangle': 'photo_library',
  'photo.on.rectangle.angled': 'photo_library',
  'play.fill': 'play_arrow',
  plus: 'add',
  'plus.circle': 'add_circle',
  'plus.circle.fill': 'add_circle',
  sparkles: 'auto_awesome',
  'square.and.arrow.down': 'download',
  'square.and.arrow.up': 'share',
  'square.and.pencil': 'edit_square',
  'star.fill': 'star',
  'text.bubble': 'sms',
  'wifi.exclamationmark': 'wifi_off',
  'xmark.circle.fill': 'cancel',
  xmark: 'close',
  'arrow.up.right.square': 'open_in_new',
  'calendar.badge.plus': 'calendar_add_on',
  circle: 'radio_button_unchecked',
  'ellipsis.circle': 'more_horiz',
  'hand.raised': 'back_hand',
  nosign: 'block',
  'rectangle.portrait.and.arrow.right': 'logout',
  'shield.lefthalf.filled': 'admin_panel_settings',
  trash: 'delete'
};

// Decoration, so screen readers skip it: iOS names every SF Symbol itself
// ("block, Privacy policy, Forward"). What the icon says goes in the words
// beside it, or in the button's accessibilityLabel.
export function Icon({ name, size = 18, color, style }) {
  const android = MATERIAL[name];
  if (process.env.EXPO_OS === 'android' && !android) {
    if (__DEV__) console.warn(`Icon: no Material Symbol for "${name}"; add one to MATERIAL in src/components/Icon.js`);
    return null;
  }
  // Android draws it as a letter of a symbol font. patches/expo-symbols keeps
  // that letter from growing with the phone's text size and out of its box.
  return (
    <SymbolView
      name={{ ios: name, android }}
      size={size}
      tintColor={color}
      style={[{ width: size, height: size }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
