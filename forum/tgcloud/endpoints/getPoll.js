import { db } from 'sdk';
import { and, asc, count, eq } from 'sdk/db';
import { pollOptions, pollVotes } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject, requirePost } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  const postId = getPositiveId(input, 'postId');
  await requirePost(postId);
  const options = await db.select().from(pollOptions).where(eq(pollOptions.postId, postId)).orderBy(asc(pollOptions.sortOrder)).all();
  const totals = await db.select({ optionId: pollVotes.optionId, total: count() })
    .from(pollVotes)
    .where(eq(pollVotes.postId, postId))
    .groupBy(pollVotes.optionId)
    .all();
  const ownVote = await db.select({ optionId: pollVotes.optionId })
    .from(pollVotes)
    .where(and(eq(pollVotes.postId, postId), eq(pollVotes.userId, userId)))
    .get();
  const own = ownVote;
  const totalByOption = new Map(totals.map((row) => [row.optionId, Number(row.total)]));
  return {
    postId,
    totalVotes: totals.reduce((sum, row) => sum + Number(row.total), 0),
    ownOptionId: own?.optionId || null,
    options: options.map((option) => ({ id: option.id, text: option.text, votes: totalByOption.get(option.id) || 0 })),
  };
}
