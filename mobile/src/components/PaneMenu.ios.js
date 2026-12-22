import { Host } from '@expo/ui';
import { Button, Menu } from '@expo/ui/swift-ui';
import { accessibilityLabel as a11yLabel, imageScale, labelStyle, tint } from '@expo/ui/swift-ui/modifiers';
import { colors } from '../theme';

// A pane header's "…" as a real pull-down menu (round 3 M9), the same as the
// full-screen chat's toolbar menu, instead of an action sheet in the middle
// of the screen. SwiftUI's Menu, so it opens from the button.
//   items  [{ key, label, icon (SF Symbol), destructive, onPress, items? }]
//          an item with `items` is a submenu
export function PaneMenu({ items, label = 'More' }) {
  if (!items?.length) return null;
  const button = (item) => (
    <Button key={item.key} label={item.label} systemImage={item.icon} role={item.destructive ? 'destructive' : 'default'} onPress={item.onPress} />
  );
  return (
    <Host matchContents colorScheme="dark">
      <Menu label={label} systemImage="ellipsis.circle" modifiers={[labelStyle('iconOnly'), imageScale('large'), tint(colors.gold), a11yLabel(label)]}>
        {items.map((item) =>
          item.items?.length ? (
            <Menu key={item.key} label={item.label} systemImage={item.icon}>
              {item.items.map(button)}
            </Menu>
          ) : (
            button(item)
          )
        )}
      </Menu>
    </Host>
  );
}
