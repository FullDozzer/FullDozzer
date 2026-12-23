import { EndpointError, db } from 'sdk';
import { eq } from 'sdk/db';
import { publicProfiles } from '../schema.js';
import { enforceRateLimit, getUserId, requireInputObject } from '../lib/forum.js';

const RESERVED = new Set(['admin', 'support', 'mellow', 'moderator', 'owner']);
const USERNAME_PATTERN = /^[a-zA-Z0-9_]+$/;

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  await enforceRateLimit('profile-update', userId, 20);

  const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : '';
  const bio = input.bio == null ? null : String(input.bio).trim();
  const username = typeof input.username === 'string' ? input.username.trim().toLowerCase() : '';
  const profileVisibility = ['public', 'followers', 'private'].includes(input.profileVisibility)
    ? input.profileVisibility
    : 'public';
  const followMode = ['open', 'requested', 'closed'].includes(input.followMode)
    ? input.followMode
    : 'open';
  const followersVisibility = ['public', 'hidden'].includes(input.followersVisibility)
    ? input.followersVisibility
    : 'public';
  const followingVisibility = ['public', 'hidden'].includes(input.followingVisibility)
    ? input.followingVisibility
    : 'public';
  const theme = ['light', 'dark', 'system'].includes(input.theme) ? input.theme : 'system';
  const notificationFlag = (value) => value === false ? 0 : 1;

  if (displayName.length < 1 || displayName.length > 40) {
    throw new EndpointError('Никнейм должен содержать от 1 до 40 символов.', { code: 'INVALID_DISPLAY_NAME' });
  }
  if (bio !== null && bio.length > 300) {
    throw new EndpointError('Описание не должно быть длиннее 300 символов.', { code: 'BIO_TOO_LONG' });
  }
  if (username.length < 3 || username.length > 24
    || !USERNAME_PATTERN.test(username) || RESERVED.has(username)) {
    throw new EndpointError('Username содержит недопустимые символы или имя зарезервировано.', { code: 'INVALID_USERNAME' });
  }

  const owner = await db.select({ userId: publicProfiles.userId })
    .from(publicProfiles)
    .where(eq(publicProfiles.username, username))
    .get();
  if (owner && owner.userId !== userId) {
    throw new EndpointError('Этот username уже занят.', { code: 'USERNAME_TAKEN' });
  }

  await db.update(publicProfiles).set({
    username,
    displayName,
    bio,
    profileVisibility,
    followMode,
    followersVisibility,
    followingVisibility,
    theme,
    notificationsFollows: notificationFlag(input.notificationsFollows),
    notificationsReplies: notificationFlag(input.notificationsReplies),
    notificationsMentions: notificationFlag(input.notificationsMentions),
    notificationsReactions: notificationFlag(input.notificationsReactions),
  }).where(eq(publicProfiles.userId, userId)).run();

  const profile = await db.select().from(publicProfiles)
    .where(eq(publicProfiles.userId, userId))
    .get();
  return {
    username: profile.username,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    bio: profile.bio,
    profileVisibility: profile.profileVisibility,
    followMode: profile.followMode,
    followersVisibility: profile.followersVisibility,
    followingVisibility: profile.followingVisibility,
    theme: profile.theme,
    notificationsFollows: Boolean(profile.notificationsFollows),
    notificationsReplies: Boolean(profile.notificationsReplies),
    notificationsMentions: Boolean(profile.notificationsMentions),
    notificationsReactions: Boolean(profile.notificationsReactions),
  };
}
