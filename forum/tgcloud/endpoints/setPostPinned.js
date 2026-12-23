import { db, EndpointError } from 'sdk';
import { and, eq, isNull } from 'sdk/db';
import { posts } from '../schema.js';
import { getPositiveId, getRole, getUserId, requireInputObject, requirePost } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  const role = await getRole(actorId);
  if (!['owner', 'admin'].includes(role)) {
    throw new EndpointError('Недостаточно полномочий.', { code: 'FORBIDDEN' });
  }
  const postId = getPositiveId(input, 'postId');
  await requirePost(postId);
  const pinned = input.pinned === true;
  await db.update(posts).set({ pinnedAt: pinned ? new Date() : null })
    .where(and(eq(posts.id, postId), isNull(posts.deletedAt))).run();
  return { postId, pinned };
}
