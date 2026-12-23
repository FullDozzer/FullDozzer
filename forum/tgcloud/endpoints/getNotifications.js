import { db } from 'sdk';
import { and, count, desc, eq, isNull } from 'sdk/db';
import { notifications } from '../schema.js';
import { getUserId, requireInputObject } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const recipientId = await getUserId(ctx);
  const limit = Number.isSafeInteger(input.limit) ? Math.min(50, Math.max(1, input.limit)) : 30;
  const rows = await db.select().from(notifications)
    .where(eq(notifications.recipientId, recipientId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit)
    .all();
  const unreadRow = await db.select({ total: count() }).from(notifications)
    .where(and(eq(notifications.recipientId, recipientId), isNull(notifications.readAt)))
    .get();
  return {
    unreadCount: Number(unreadRow?.total || 0),
    items: rows.map((row) => ({
      id: row.id,
      type: row.type,
      title: row.title,
      body: row.body,
      targetType: row.targetType,
      targetId: row.targetId,
      read: Boolean(row.readAt),
      createdAt: row.createdAt,
    })),
  };
}
