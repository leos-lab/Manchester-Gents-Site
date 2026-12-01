import { Host, Switch } from '@expo/ui';
import { tint } from '@expo/ui/swift-ui/modifiers';
import { colors } from '../theme';

const GOLD = [tint(colors.gold)];

// A native SwiftUI toggle with its label, in the club's gold, filling the
// row it's in.
export function NativeSwitch({ label, value, onValueChange, disabled }) {
  return (
    <Host matchContents={{ vertical: true }} colorScheme="dark" style={{ alignSelf: 'stretch' }}>
      <Switch label={label} value={value} onValueChange={onValueChange} disabled={disabled} modifiers={GOLD} />
    </Host>
  );
}
