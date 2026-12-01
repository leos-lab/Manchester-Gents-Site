import { useCallback } from 'react';
import { Alert, Linking, Platform } from 'react-native';
import { useRouter } from 'expo-router';
// The add-to-calendar sheet lives in the legacy API since SDK 58.
import * as Calendar from 'expo-calendar/legacy';
import { directionsUrl } from './nights';

export async function addNightToCalendar(event) {
  try {
    await Calendar.createEventInCalendarAsync({
      title: `Manchester Gents: ${event.title}`,
      startDate: new Date(event.startTime),
      endDate: new Date(event.endTime || new Date(event.startTime).getTime() + 3 * 3600 * 1000),
      location: event.location || undefined,
      notes: event.subtitle || undefined
    });
  } catch (e) {
    Alert.alert('Couldn’t open your calendar', e.message);
  }
}

export function openDirections(location) {
  const url = directionsUrl(location, Platform.OS);
  if (url) Linking.openURL(url).catch(() => Alert.alert('Couldn’t open maps', location));
}

// What a cover button does (keys from coverActions() in src/lib/nights.js).
export function useNightActions() {
  const router = useRouter();
  return useCallback(
    (action, event) => {
      switch (action.key) {
        case 'rsvp':
          return router.push({ pathname: '/rsvp', params: { id: event.id } });
        case 'chat':
          return router.push(`/chat/new?eventId=${encodeURIComponent(event.id)}`);
        case 'calendar':
          return addNightToCalendar(event);
        case 'directions':
          return openDirections(event.location);
        case 'photos':
          return router.push(`/gallery/${event.id}`);
        case 'night':
          return router.push(`/event/${event.id}`);
        default:
          return action.onPress?.();
      }
    },
    [router]
  );
}
