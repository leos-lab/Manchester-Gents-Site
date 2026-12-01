import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { api } from './api';
import { nightsOverview } from './nights';

// Upcoming and past nights (/api/v1/events), reloaded whenever the screen
// comes into focus, plus the overview: the night to lead with, later nights
// and past nights.
export function useNights() {
  const [lists, setLists] = useState(null); // { upcoming, past }
  const [error, setError] = useState(null);

  const reload = useCallback(async () => {
    try {
      const [up, past] = await Promise.all([api.events('upcoming'), api.events('past')]);
      setLists({ upcoming: up.events || [], past: past.events || [] });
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

  const overview = lists ? nightsOverview(lists.upcoming, lists.past) : null;
  return { lists, overview, error, reload };
}

// Window-sized cover heights: most of a phone screen, less on a short, wide
// window (the folded iPhone Duo's outer display is 466pt tall).
export function coverHeight({ width, height }) {
  if (width > height) return Math.round(Math.max(360, Math.min(height * 0.86, 620)));
  return Math.round(Math.max(460, Math.min(height * 0.74, 760)));
}
