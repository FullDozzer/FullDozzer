import { db, EndpointError } from 'sdk';
import { and, eq, isNull } from 'sdk/db';
import { notifications } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const recipientId = await getUserId(ctx);
  if (input.all === true) {
    await db.update(notifications).set({ readAt: new Date() })
      .where(and(eq(notifications.recipientId, recipientId), isNull(notifications.readAt))).run();
    return { updated: true };
  }
  const notificationId = getPositiveId(input, 'notificationId');
  await db.update(notifications).set({ readAt: new Date() })
    .where(and(eq(notifications.id, notificationId), eq(notifications.recipientId, recipientId), isNull(notifications.readAt)))
    .run();
  return { updated: true };
}
