import { useLocalSearchParams } from 'expo-router';
import { AdminMember } from '../../../../src/screens/AdminMember';
import { useCollapseIntoSplit } from '../../../../src/lib/duo';

// The Members list adds pane=members: unfolding an iPhone Duo then moves the
// member back beside the list (src/lib/duo.js).
export default function AdminMemberScreen() {
  const { id, pane } = useLocalSearchParams();
  useCollapseIntoSplit({ pane, selection: { id } });
  return <AdminMember id={id} />;
}
