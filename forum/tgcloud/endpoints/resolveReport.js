import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { reports } from '../schema.js';
import { posts, comments, reactions, bookmarks } from '../schema.js';
import { isNull, and } from 'sdk/db';
import { getPositiveId, getUserId, requireInputObject, requireRole, writeAudit } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin', 'moderator']);
  const reportId = getPositiveId(input, 'reportId');
  const resolution = typeof input.resolution === 'string' ? input.resolution : '';
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (!['closed', 'removed', 'warned', 'banned'].includes(resolution)) {
    throw new EndpointError('Укажите допустимое решение.', { code: 'INVALID_RESOLUTION' });
  }
  if (!reason) throw new EndpointError('Укажите причину решения.', { code: 'RESOLUTION_REASON_REQUIRED' });

  const report = await db.select().from(reports).where(eq(reports.id, reportId)).get();
  if (!report) throw new EndpointError('Жалоба не найдена.', { code: 'REPORT_NOT_FOUND' });
  await db.update(reports).set({
    status: 'resolved',
    resolution,
    resolvedBy: actorId,
    resolvedReason: reason,
  }).where(eq(reports.id, reportId)).run();
  if (resolution === 'removed') {
    if (report.targetType === 'post') {
      await db.update(posts).set({ body: '', section: null, mediaType: 'none', mediaUrl: null, deletedAt: new Date() })
        .where(and(eq(posts.id, report.targetId), isNull(posts.deletedAt))).run();
      await db.update(comments).set({ body: '', deletedAt: new Date() })
        .where(and(eq(comments.postId, report.targetId), isNull(comments.deletedAt))).run();
      await db.delete(reactions).where(eq(reactions.postId, report.targetId)).run();
      await db.delete(bookmarks).where(eq(bookmarks.postId, report.targetId)).run();
    } else {
      await db.update(comments).set({ body: '', deletedAt: new Date() })
        .where(and(eq(comments.id, report.targetId), isNull(comments.deletedAt))).run();
    }
  }
  await writeAudit(actorId, reportId, 'report', 'resolve_report', reason, report.status, 'resolved');
  return { id: reportId, status: 'resolved', resolution };
}
