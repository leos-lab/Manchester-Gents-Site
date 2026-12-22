import { useCallback } from 'react';
import { Linking, ToastAndroid } from 'react-native';
import { Alert } from './alert';
import { useRouter, useSegments } from 'expo-router';
import { api } from './api';
// The add-to-calendar sheet lives in the legacy API since SDK 58.
import * as Calendar from 'expo-calendar/legacy';
import { directionsUrl } from './nights';
import { tabHref } from './tabRoutes';
import { notifyNightsChanged } from './nightEvents';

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
  const url = directionsUrl(location, process.env.EXPO_OS);
  if (url) Linking.openURL(url).catch(() => Alert.alert('Couldn’t open maps', location));
}

// Where a night opens: inside the tab it was opened from (so the tab bar
// stays, including the folded iPhone Duo's rail), or on its own.
export function nightHref(id, tab) {
  return tab ? `/${tab}/event/${id}` : `/event/${id}`;
}
export function galleryHref(id, tab) {
  return tab ? `/${tab}/gallery/${id}` : `/gallery/${id}`;
}

// The tab a screen sits in ('home', 'events', …), or null outside the tabs.
export function useTab() {
  const segments = useSegments();
  return segments[0] === '(tabs)' ? segments[1] || null : null;
}

// A function from a path to the same screen inside this tab, when the tab
// has it (src/lib/tabRoutes.js): `router.push(href('/member/12'))`.
export function useTabHref() {
  const tab = useTab();
  return useCallback((path) => tabHref(path, tab), [tab]);
}

// Gives a place back, or leaves the waiting list (the same request), after
// asking. `onDone` runs once it's done.
export function confirmGiveBack(event, { going, onDone, onBusy } = {}) {
  Alert.alert(
    going ? 'Give your place back?' : 'Leave the waiting list?',
    going ? 'Someone on the waiting list can have it. You’ll also leave the night’s chat.' : undefined,
    [
      { text: going ? 'Keep my place' : 'Stay on it', style: 'cancel' },
      {
        text: going ? 'Give it back' : 'Leave',
        style: 'destructive',
        onPress: async () => {
          onBusy?.(true);
          try {
            await api.cancelRsvp(event.id);
            notifyNightsChanged(event.id);
            await onDone?.();
            // Say it worked: the screen just changes back otherwise.
            const said = going ? 'Your place is free for someone else.' : 'You’re off the waiting list.';
            if (process.env.EXPO_OS === 'android') ToastAndroid.show(said, ToastAndroid.SHORT);
            else Alert.alert('Done', said);
          } catch (e) {
            Alert.alert('Couldn’t do that', e.message);
          } finally {
            onBusy?.(false);
          }
        }
      }
    ]
  );
}

// What a cover button does (keys from coverActions() in src/lib/nights.js).
// `tab`: the tab the screen is in, so nights and photos open inside it.
export function useNightActions(tab) {
  const router = useRouter();
  return useCallback(
    (action, event) => {
      switch (action.key) {
        case 'rsvp':
          return router.push({ pathname: '/rsvp', params: { id: event.id } });
        case 'chat':
          return router.push(tabHref(`/chat/new?eventId=${encodeURIComponent(event.id)}`, tab));
        case 'calendar':
          return addNightToCalendar(event);
        case 'directions':
          return openDirections(event.location);
        case 'photos':
          return router.push(galleryHref(event.id, tab));
        case 'night':
          return router.push(nightHref(event.id, tab));
        default:
          return action.onPress?.();
      }
    },
    [router, tab]
  );
}
