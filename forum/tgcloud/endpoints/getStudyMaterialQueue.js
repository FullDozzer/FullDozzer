import { db } from 'sdk';
import { asc, eq } from 'sdk/db';
import { studyMaterials } from '../schema.js';
import { getUserId, requireInputObject, requireRole } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  await requireRole(userId, ['owner', 'admin', 'moderator']);
  const items = await db.select().from(studyMaterials)
    .where(eq(studyMaterials.status, 'pending'))
    .orderBy(asc(studyMaterials.createdAt))
    .limit(50)
    .all();
  return items.map(({ id, title, category, keywords, content, createdAt }) => ({
    id, title, category, keywords, content, createdAt,
  }));
}
