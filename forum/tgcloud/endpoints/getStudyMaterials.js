import { db } from 'sdk';
import { asc, desc, eq } from 'sdk/db';
import { studyMaterials } from '../schema.js';
import { getUserId, requireInputObject } from '../lib/forum.js';

function normalize(value) {
  return String(value || '').toLocaleLowerCase('ru-RU').replaceAll('ё', 'е');
}

export default async function (input, ctx) {
  requireInputObject(input);
  await getUserId(ctx);
  const query = typeof input.query === 'string' ? normalize(input.query.trim()).slice(0, 100) : '';
  const category = typeof input.category === 'string' ? input.category.trim().slice(0, 40) : '';
  const rows = await db.select().from(studyMaterials)
    .where(eq(studyMaterials.status, 'approved'))
    .orderBy(desc(studyMaterials.createdAt), asc(studyMaterials.id))
    .limit(500)
    .all();
  const categories = [...new Set(rows.map((row) => row.category).filter(Boolean))]
    .sort((first, second) => first.localeCompare(second, 'ru'));
  const terms = query.split(/\s+/).filter(Boolean);
  const matches = rows.filter((row) => {
    if (category && row.category !== category) return false;
    const searchable = normalize(`${row.title} ${row.category || ''} ${row.keywords} ${row.content}`);
    return terms.every((term) => searchable.includes(term));
  });
  const limit = Number.isSafeInteger(input.limit) ? Math.min(50, Math.max(1, input.limit)) : 30;
  const offset = Number.isSafeInteger(input.offset) ? Math.max(0, Math.min(10000, input.offset)) : 0;
  return {
    categories,
    total: matches.length,
    items: matches.slice(offset, offset + limit).map((row) => ({
      id: row.id,
      title: row.title,
      category: row.category,
      keywords: row.keywords,
      content: row.content,
      createdAt: row.createdAt,
    })),
  };
}
