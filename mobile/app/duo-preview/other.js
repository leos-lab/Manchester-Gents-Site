import { View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { colors } from '../../src/theme';

// Second tab of the developer-only Duo preview: switch here and fold, then
// come back, to check the list pushes the open row once it's showing again.
export default function DuoPreviewOther() {
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.navy }}>
      <EmptyState symbol="square" title="Another tab" message="Fold or unfold here, then go back to Split." />
    </View>
  );
}
