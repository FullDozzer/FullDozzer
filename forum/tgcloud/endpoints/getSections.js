import { db } from 'sdk';
import { and, asc, count, isNotNull, isNull, eq } from 'sdk/db';
import { posts, sections } from '../schema.js';
import { getUserId, requireInputObject } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  await getUserId(ctx);
  const managed = await db.select().from(sections).where(eq(sections.active, 1)).orderBy(asc(sections.sortOrder)).all();
  const derived = await db.select({ name: posts.section, postCount: count() })
    .from(posts)
    .where(and(isNotNull(posts.section), isNull(posts.deletedAt)))
    .groupBy(posts.section)
    .orderBy(asc(posts.section))
    .limit(100)
    .all();
  const postCountByName = new Map(derived.map((row) => [row.name, Number(row.postCount)]));
  if (managed.length > 0) {
    return managed.map((section) => ({
      id: section.id,
      name: section.name,
      description: section.description,
      active: true,
      sortOrder: section.sortOrder,
      postCount: postCountByName.get(section.name) || 0,
    }));
  }
  return derived.map((row) => ({ id: null, name: row.name, postCount: Number(row.postCount), active: true }));
}
