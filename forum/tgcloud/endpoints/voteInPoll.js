import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { pollOptions, pollVotes, posts } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject, requirePost } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  const postId = getPositiveId(input, 'postId');
  const optionId = getPositiveId(input, 'optionId');
  const post = await requirePost(postId);
  if (post.postType !== 'poll') throw new EndpointError('Публикация не является опросом.', { code: 'NOT_POLL' });
  const option = await db.select().from(pollOptions)
    .where(eq(pollOptions.id, optionId)).get();
  if (!option || option.postId !== postId) throw new EndpointError('Вариант опроса не найден.', { code: 'POLL_OPTION_NOT_FOUND' });
  await db.run(
    `INSERT OR IGNORE INTO forum_poll_votes (post_id, option_id, user_id)
     VALUES (:postId, :optionId, :userId)`,
    { ':postId': postId, ':optionId': optionId, ':userId': userId },
  );
  return { voted: true, optionId };
}
