import { db, EndpointError } from 'sdk';
import { and, asc, eq, isNull, count } from 'sdk/db';
import { comments, pollOptions, pollVotes, posts } from '../schema.js';
import {
  isBlockedBetween,
  getPositiveId,
  getUserId,
  hydrateComments,
  hydratePosts,
  requireInputObject,
  requirePost,
} from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  const postId = getPositiveId(input, 'postId', 'INVALID_POST_ID');
  const post = await requirePost(postId);
  await db.update(posts).set({ views: (post.views || 0) + 1 })
    .where(eq(posts.id, postId)).run();
  if (await isBlockedBetween(userId, post.authorId)) {
    throw new EndpointError('Публикация недоступна из-за блокировки.', { code: 'BLOCKED' });
  }
  const [publicPost] = await hydratePosts([post], userId);
  if (!publicPost) throw new EndpointError('Публикация не найдена.', { code: 'POST_NOT_FOUND' });

  const commentRows = await db.select().from(comments)
    .where(and(eq(comments.postId, postId), isNull(comments.deletedAt)))
    .orderBy(asc(comments.createdAt), asc(comments.id))
    .limit(100)
    .all();
  let poll = null;
  if (post.postType === 'poll') {
    const options = await db.select().from(pollOptions).where(eq(pollOptions.postId, postId)).orderBy(asc(pollOptions.sortOrder)).all();
    const totals = await db.select({ optionId: pollVotes.optionId, total: count() })
      .from(pollVotes).where(eq(pollVotes.postId, postId)).groupBy(pollVotes.optionId).all();
    const own = await db.select({ optionId: pollVotes.optionId }).from(pollVotes)
      .where(and(eq(pollVotes.postId, postId), eq(pollVotes.userId, userId))).get();
    const totalsByOption = new Map(totals.map((row) => [row.optionId, Number(row.total)]));
    poll = {
      ownOptionId: own?.optionId || null,
      totalVotes: totals.reduce((sum, row) => sum + Number(row.total), 0),
      options: options.map((option) => ({ id: option.id, text: option.text, votes: totalsByOption.get(option.id) || 0 })),
    };
  }
  return { ...publicPost, views: (post.views || 0) + 1, postType: post.postType, poll, commentItems: await hydrateComments(commentRows, userId) };
}
