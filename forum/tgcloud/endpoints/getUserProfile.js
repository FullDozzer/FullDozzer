import { db, EndpointError } from 'sdk';
import { and, count, eq, isNull } from 'sdk/db';
import { follows, posts, publicProfiles } from '../schema.js';
import {
  getPrefixesForUsers,
  getUserId,
  isBlockedBetween,
  isFollowing,
  requireInputObject,
} from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const viewerId = await getUserId(ctx);

  let profile;
  if (typeof input.username === 'string' && input.username.trim()) {
    const username = input.username.trim().toLowerCase();
    profile = await db.select().from(publicProfiles)
      .where(eq(publicProfiles.username, username))
      .get();
  } else if (Number.isSafeInteger(input.userId) && input.userId > 0) {
    profile = await db.select().from(publicProfiles)
      .where(eq(publicProfiles.userId, input.userId))
      .get();
  }

  if (!profile) {
    throw new EndpointError('Профиль не найден.', { code: 'PROFILE_NOT_FOUND' });
  }

  if (await isBlockedBetween(viewerId, profile.userId)) {
    throw new EndpointError('Профиль недоступен из-за блокировки.', { code: 'BLOCKED' });
  }

  const canViewProfile = profile.profileVisibility === 'public'
    || profile.profileVisibility === 'followers' && await isFollowing(viewerId, profile.userId)
    || viewerId === profile.userId;
  if (!canViewProfile) {
    return {
      userId: profile.userId,
      username: profile.username,
      displayName: profile.displayName,
      avatarUrl: profile.avatarUrl,
      bio: null,
      isPrivate: true,
    };
  }

  const [followerRow, followingRow, postRow, userPrefixMap] = await Promise.all([
    db.select({ total: count() }).from(follows)
      .where(and(eq(follows.followeeId, profile.userId), eq(follows.status, 'following'))).get(),
    db.select({ total: count() }).from(follows)
      .where(and(eq(follows.followerId, profile.userId), eq(follows.status, 'following'))).get(),
    db.select({ total: count() }).from(posts)
      .where(and(eq(posts.authorId, profile.userId), isNull(posts.deletedAt))).get(),
    getPrefixesForUsers([profile.userId]),
  ]);

  return {
    userId: profile.userId,
    username: profile.username,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    prefixes: userPrefixMap.get(profile.userId) || [],
    bio: profile.bio,
    isPrivate: false,
    stats: {
      posts: Number(postRow?.total || 0),
      followers: Number(followerRow?.total || 0),
      following: Number(followingRow?.total || 0),
    },
  };
}
