import { Redirect } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { IS_DEV_BUILD } from '../../src/config';
import { colors } from '../../src/theme';

// Developer-only iPhone Duo layout preview (src/screens/DuoPreview.js), laid
// out like the signed-in tabs: native tabs, a stack with a transparent header,
// and the list + detail screen inside.
export default function DuoPreviewTabs() {
  if (!IS_DEV_BUILD) return <Redirect href="/" />;
  return (
    <NativeTabs tintColor={colors.gold} minimizeBehavior="onScrollDown">
      <NativeTabs.Trigger name="(list)">
        <NativeTabs.Trigger.Icon sf="rectangle.split.2x1" md="view_column" />
        <NativeTabs.Trigger.Label>Split</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="other">
        <NativeTabs.Trigger.Icon sf="square" md="crop_square" />
        <NativeTabs.Trigger.Label>Other</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
