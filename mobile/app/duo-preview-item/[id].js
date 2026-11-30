import { Redirect, useLocalSearchParams } from 'expo-router';
import { IS_DEV_BUILD } from '../../src/config';
import { useCollapseIntoSplit } from '../../src/lib/duo';
import { DuoPreviewDetail } from '../../src/screens/DuoPreview';

// Developer-only iPhone Duo layout preview: a row pushed over the tabs, as
// app/chat/[roomId].js is over the Chats tab.
export default function DuoPreviewItemScreen() {
  const { id, pane } = useLocalSearchParams();
  useCollapseIntoSplit({ pane, selection: { id } });
  if (!IS_DEV_BUILD) return <Redirect href="/" />;
  return <DuoPreviewDetail id={id} />;
}
