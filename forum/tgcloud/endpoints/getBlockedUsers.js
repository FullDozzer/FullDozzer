import { db } from 'sdk';
import { desc, eq, inArray } from 'sdk/db';
import { blocks, publicProfiles } from '../schema.js';
import { getUserId, requireInputObject } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const viewerId = await getUserId(ctx);
  const rows = await db.select({ userId: blocks.blockedId })
    .from(blocks)
    .where(eq(blocks.blockerId, viewerId))
    .orderBy(desc(blocks.createdAt)).all();
  if (rows.length === 0) return [];
  const userIds = rows.map((row) => row.userId);
  const profiles = await db.select({
    userId: publicProfiles.userId,
    username: publicProfiles.username,
    displayName: publicProfiles.displayName,
    avatarUrl: publicProfiles.avatarUrl,
  }).from(publicProfiles).where(inArray(publicProfiles.userId, userIds)).all();
  const profileById = new Map(profiles.map((profile) => [profile.userId, profile]));
  return rows.map((row) => ({
    userId: row.userId,
    ...(profileById.get(row.userId) || {
      username: 'участник',
      displayName: 'Участник',
      avatarUrl: null,
    }),
  }));
}
