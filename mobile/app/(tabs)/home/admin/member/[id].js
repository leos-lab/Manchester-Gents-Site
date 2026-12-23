import { useLocalSearchParams } from 'expo-router';
import { AdminMember } from '../../../../../src/screens/AdminMember';
import { CollapsingPlaceholder, useCollapseIntoSplit } from '../../../../../src/lib/duo';

// The Members list adds pane=members: unfolding an iPhone Duo then moves the
// member back beside the list (src/lib/duo.js).
export default function AdminMemberScreen() {
  const { id, pane } = useLocalSearchParams();
  const collapsing = useCollapseIntoSplit({ pane, selection: { id } });
  // Unfolding: it's moving into the pane beside the list, so draw nothing here.
  if (collapsing) return <CollapsingPlaceholder />;
  return <AdminMember id={id} />;
}
