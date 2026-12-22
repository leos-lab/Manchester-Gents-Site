import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { api } from './api';
import { loadContent } from './content';
import { clubCoverFromHero, withCovers } from './cover';
import { nightsOverview } from './nights';
import { useNightsChanged } from './nightEvents';

// Upcoming and past nights (/api/v1/events), reloaded whenever the screen
// comes into focus, plus the overview: the night to lead with, later nights
// and past nights. Each night carries its `cover`, chosen as the website
// chooses it (src/lib/cover.js), so a night looks the same everywhere.
export function useNights() {
  const [lists, setLists] = useState(null); // { upcoming, past }
  const [error, setError] = useState(null);

  const reload = useCallback(async () => {
    try {
      const [up, past, content] = await Promise.all([
        api.events('upcoming'),
        api.events('past'),
        loadContent().catch(() => null)
      ]);
      const candidates = [...(up.events || []), ...(past.events || [])];
      const covers = { candidates, club: clubCoverFromHero(content?.hero) };
      setLists({ upcoming: withCovers(up.events, covers), past: withCovers(past.events, covers) });
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );
  useNightsChanged(reload);

  const overview = lists ? nightsOverview(lists.upcoming, lists.past) : null;
  return { lists, overview, error, reload };
}

// Window-sized cover heights: most of a phone screen, less on a short, wide
// window (the folded iPhone Duo's outer display is 466pt tall).
export function coverHeight({ width, height }) {
  if (width > height) return Math.round(Math.max(360, Math.min(height * 0.86, 620)));
  return Math.round(Math.max(460, Math.min(height * 0.74, 760)));
}
