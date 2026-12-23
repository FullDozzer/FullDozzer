import { db } from 'sdk';
import { and, eq } from 'sdk/db';
import { blocks, follows } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const viewerId = await getUserId(ctx);
  const targetId = getPositiveId(input, 'userId');
  const relation = await db.select().from(follows).where(
    and(eq(follows.followerId, viewerId), eq(follows.followeeId, targetId)),
  ).get();
  const blockedByMe = await db.select().from(blocks).where(
    and(eq(blocks.blockerId, viewerId), eq(blocks.blockedId, targetId)),
  ).get();
  const blockedMe = await db.select().from(blocks).where(
    and(eq(blocks.blockerId, targetId), eq(blocks.blockedId, viewerId)),
  ).get();
  return {
    status: blockedByMe ? 'blocked' : relation?.status || 'none',
    blockedMe: Boolean(blockedMe),
  };
}
