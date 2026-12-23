import { db, EndpointError } from 'sdk';
import {
  enforceRateLimit,
  getPositiveId,
  getUserId,
  requireComment,
  requireInputObject,
  requirePost,
  requireUnblocked,
} from '../lib/forum.js';

const reasons = new Set(['spam', 'harassment', 'personal_data', 'other']);

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  const targetType = input.targetType;
  const targetId = getPositiveId(input, 'targetId', 'INVALID_TARGET_ID');
  const reason = input.reason;

  if (targetType !== 'post' && targetType !== 'comment') {
    throw new EndpointError('Укажите корректный тип жалобы.', { code: 'INVALID_TARGET_TYPE' });
  }
  if (typeof reason !== 'string' || !reasons.has(reason)) {
    throw new EndpointError('Выберите причину жалобы.', { code: 'INVALID_REASON' });
  }

  let targetText;
  if (targetType === 'post') {
    const post = await requirePost(targetId);
    await requireUnblocked(userId, post.authorId);
    if (post.authorId === userId) {
      throw new EndpointError('Нельзя пожаловаться на собственную публикацию.', { code: 'OWN_CONTENT' });
    }
    targetText = post.body;
  } else {
    const comment = await requireComment(targetId);
    await requireUnblocked(userId, comment.authorId);
    if (comment.authorId === userId) {
      throw new EndpointError('Нельзя пожаловаться на собственный комментарий.', { code: 'OWN_CONTENT' });
    }
    targetText = comment.body;
    await requirePost(comment.postId);
  }

  await enforceRateLimit('report', userId, 10);
  const result = await db.run(
    'INSERT OR IGNORE INTO forum_reports (reporter_id, target_type, target_id, reason, target_text) VALUES (:reporterId, :targetType, :targetId, :reason, :targetText)',
    {
      ':reporterId': userId,
      ':targetType': targetType,
      ':targetId': targetId,
      ':reason': reason,
      ':targetText': targetText,
    },
  );
  return { reported: result.rowsAffected > 0 };
}
