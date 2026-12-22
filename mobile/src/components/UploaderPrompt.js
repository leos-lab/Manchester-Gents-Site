// Who photos added to a night's gallery are credited to: "Name (@handle)"
// for the member. The question itself is the "Add photos" sheet
// (app/upload-credit.js).
export function uploaderLabel(user) {
  const name = user?.preferredName?.trim() || user?.firstName?.trim() || user?.name?.split(' ')[0] || 'Member';
  return user?.instagram?.handle ? `${name} (@${user.instagram.handle})` : name;
}
