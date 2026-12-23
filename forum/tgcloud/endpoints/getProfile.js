import { db } from 'sdk';
import { and, count, eq, isNull } from 'sdk/db';
import { follows, posts, publicProfiles, roleAssignments } from '../schema.js';
import { getPrefixesForUsers, getUserId } from '../lib/forum.js';
import { COLLEGE_GROUPS } from '../lib/collegeGroups.js';

export default async function (_input, ctx) {
  const userId = await getUserId(ctx);
  const [profile, role, followerRow, followingRow, postRow, userPrefixMap] = await Promise.all([
    db.select().from(publicProfiles).where(eq(publicProfiles.userId, userId)).get(),
    db.select().from(roleAssignments).where(eq(roleAssignments.userId, userId)).get(),
    db.select({ total: count() }).from(follows)
      .where(and(eq(follows.followeeId, userId), eq(follows.status, 'following'))).get(),
    db.select({ total: count() }).from(follows)
      .where(and(eq(follows.followerId, userId), eq(follows.status, 'following'))).get(),
    db.select({ total: count() }).from(posts)
      .where(and(eq(posts.authorId, userId), isNull(posts.deletedAt))).get(),
    getPrefixesForUsers([userId]),
  ]);
  if (!profile) throw new Error('Профиль аккаунта не найден.');
  return {
    authenticated: true,
    userId,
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
    collegeGroupId: profile.collegeGroupId || null,
    collegeGroupName: COLLEGE_GROUPS.find((group) => group.id === profile.collegeGroupId)?.name || null,
    role: role?.role || 'member',
    prefixes: userPrefixMap.get(userId) || [],
    stats: {
      posts: Number(postRow?.total || 0),
      followers: Number(followerRow?.total || 0),
      following: Number(followingRow?.total || 0),
    },
  };
}
