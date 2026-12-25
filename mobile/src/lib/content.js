import { useEffect, useState } from 'react';
import { api } from './api';
import { hiddenPhotos } from './hiddenPhotos';
import { kept } from './kept';

// Community guidelines, privacy policy, photography notice and welcome-screen
// covers from /api/v1/content. Shared, ten minutes at a time: a cover can be
// taken down. One hidden on this phone, it's asked for again at once.
const content = kept({ load: () => api.content(), keepMs: 10 * 60_000, about: hiddenPhotos });

export const loadContent = content.get;

export function useContent() {
  const [shown, setShown] = useState(content.now);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (shown) return;
    loadContent()
      .then(setShown)
      .catch((e) => setError(e.message));
  }, [shown]);
  return { content: shown, error, retry: () => loadContent().then(setShown).catch((e) => setError(e.message)) };
}
