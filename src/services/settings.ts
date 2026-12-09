import { db } from '../db/database';
import { defaultProfile, defaultSettings } from '../db/defaults';
import type { Profile, Settings } from '../types';
import { nowISO } from '../utils/id';
import { profileSchema, settingsSchema, validate } from './schemas';

export async function updateSettings(patch: Partial<Omit<Settings, 'id' | 'updatedAt'>>): Promise<Settings> {
  const now = nowISO();
  const current = (await db.settings.get('me')) ?? defaultSettings(now);
  const next = validate(settingsSchema, { ...current, ...patch, id: 'me', updatedAt: now }) as Settings;
  await db.settings.put(next);
  return next;
}

export async function updateProfile(patch: Partial<Omit<Profile, 'id' | 'updatedAt'>>): Promise<Profile> {
  const now = nowISO();
  const current = (await db.profile.get('me')) ?? defaultProfile(now);
  const merged = { ...current, ...patch, id: 'me', updatedAt: now };
  if (!merged.email) delete merged.email;
  if (!merged.photo) delete merged.photo;
  if (!merged.bio) delete merged.bio;
  if (!merged.startDate) delete merged.startDate;
  const next = validate(profileSchema, merged) as Profile;
  await db.profile.put(next);
  return next;
}
