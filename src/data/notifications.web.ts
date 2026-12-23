import type { Reminder } from '../domain/insights';

export const notificationsAllowed = async () => false;
export const askForNotifications = async () => false;
export const scheduleReminders = async (_reminders: Reminder[], _hour: number) => {};
