import { Platform } from 'react-native';
import type { Reminder } from '../domain/insights';
import { formatDate, parts } from '../lib/dates';

/** iOS keeps at most 64 scheduled notifications per app. */
const MAX_SCHEDULED = 60;
const CHANNEL = 'reminders';

// Loaded on first use, so the app still runs where the module is missing, as in some Expo Go versions.
function load(): typeof import('expo-notifications') | undefined {
  try {
    return require('expo-notifications');
  } catch {
    return undefined;
  }
}

export async function notificationsAllowed(): Promise<boolean> {
  return (await load()?.getPermissionsAsync())?.granted ?? false;
}

export async function askForNotifications(): Promise<boolean> {
  return (await load()?.requestPermissionsAsync())?.granted ?? false;
}

/**
 * Replaces all scheduled notifications. Text leaves out names and amounts, because it shows on
 * the lock screen.
 */
export async function scheduleReminders(reminders: Reminder[], hour: number): Promise<void> {
  const api = load();
  if (!api || !(await notificationsAllowed())) return;
  await api.cancelAllScheduledNotificationsAsync();
  if (Platform.OS === 'android') {
    await api.setNotificationChannelAsync(CHANNEL, { name: 'Reminders', importance: api.AndroidImportance.DEFAULT });
  }
  const now = new Date();
  const upcoming = reminders
    .flatMap((r) => [...new Set([r.from, r.date])].map((day) => ({ reminder: r, at: atHour(day, hour) })))
    .filter(({ at }) => at > now)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, MAX_SCHEDULED);
  for (const { reminder, at } of upcoming) {
    await api.scheduleNotificationAsync({
      content: { title: reminder.title, body: `Due ${formatDate(reminder.date)}. Open APEX Rental for details.` },
      trigger: { type: api.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  }
}

function atHour(day: string, hour: number): Date {
  const { year, month, day: date } = parts(day);
  return new Date(year, month, date, hour);
}
