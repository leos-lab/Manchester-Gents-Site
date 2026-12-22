import { Link } from 'expo-router';

// Opens `href` when its child is tapped; on iOS, pressing and holding shows a
// preview of the screen and a menu (`menu`: [{ title, icon, onPress,
// destructive }]), as system apps do. Without `href` the child is returned
// as it is (e.g. a night shown beside the list on an unfolded iPhone Duo,
// which selects instead of opening). `size` ({ width, height }) is the
// preview's, for a screen that draws itself to fit; otherwise iOS decides. The child takes the press: give it no
// onPress of its own.
export function PreviewLink({ href, menu, preview = true, size, children }) {
  if (!href) return children;
  const items = (menu || []).filter(Boolean);
  return (
    <Link href={href} asChild>
      <Link.Trigger>{children}</Link.Trigger>
      {preview ? <Link.Preview style={size} /> : null}
      {items.length ? (
        <Link.Menu>
          {items.map((item) => (
            <Link.MenuAction key={item.title} title={item.title} icon={item.icon} destructive={item.destructive} onPress={item.onPress} />
          ))}
        </Link.Menu>
      ) : null}
    </Link>
  );
}
