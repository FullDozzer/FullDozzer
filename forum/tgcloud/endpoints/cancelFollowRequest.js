import { db } from 'sdk';
import { and, eq } from 'sdk/db';
import { follows } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const followerId = await getUserId(ctx);
  const followeeId = getPositiveId(input, 'userId');
  await db.delete(follows).where(
    and(eq(follows.followerId, followerId), eq(follows.followeeId, followeeId), eq(follows.status, 'pending')),
  ).run();
  return { status: 'none' };
}
