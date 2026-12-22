import { Host, Switch } from '@expo/ui';
import { tint } from '@expo/ui/swift-ui/modifiers';
import { colors } from '../theme';

const GOLD = [tint(colors.gold)];

// A native SwiftUI toggle with its label, in the club's gold, filling the
// row it's in.
export function NativeSwitch({ label, value, onValueChange, disabled }) {
  return (
    // ignoreSafeArea: a host keeps the screen's safe area, so a switch scrolled
    // under the header or tab bar drew itself over the text below it.
    <Host matchContents={{ vertical: true }} ignoreSafeArea="all" colorScheme="dark" style={{ alignSelf: 'stretch' }}>
      <Switch label={label} value={value} onValueChange={onValueChange} disabled={disabled} modifiers={GOLD} />
    </Host>
  );
}
