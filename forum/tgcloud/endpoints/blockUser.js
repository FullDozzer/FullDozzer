import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { blocks, follows } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const blockerId = await getUserId(ctx);
  const blockedId = getPositiveId(input, 'userId');
  if (blockerId === blockedId) throw new EndpointError('Нельзя заблокировать себя.', { code: 'SELF_BLOCK' });
  await db.run(
    `INSERT OR IGNORE INTO forum_blocks (blocker_id, blocked_id) VALUES (:blockerId, :blockedId)`,
    { ':blockerId': blockerId, ':blockedId': blockedId },
  );
  await db.delete(follows).where(
    and(eq(follows.followerId, blockerId), eq(follows.followeeId, blockedId)),
  ).run();
  await db.delete(follows).where(
    and(eq(follows.followerId, blockedId), eq(follows.followeeId, blockerId)),
  ).run();
  return { status: 'blocked' };
}
