import { db } from 'sdk';
import { and, eq } from 'sdk/db';
import { blocks } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const blockerId = await getUserId(ctx);
  const blockedId = getPositiveId(input, 'userId');
  await db.delete(blocks).where(and(eq(blocks.blockerId, blockerId), eq(blocks.blockedId, blockedId))).run();
  return { status: 'none' };
}
