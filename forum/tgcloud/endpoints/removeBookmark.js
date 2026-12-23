import { db } from 'sdk';
import { and, eq } from 'sdk/db';
import { bookmarks } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject, requirePost } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  const postId = getPositiveId(input, 'postId', 'INVALID_POST_ID');
  await requirePost(postId);

  await db.delete(bookmarks)
    .where(and(eq(bookmarks.postId, postId), eq(bookmarks.userId, userId)))
    .run();
  return { bookmarked: false };
}
