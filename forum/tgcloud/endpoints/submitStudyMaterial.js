import { db, EndpointError } from 'sdk';
import { studyMaterials } from '../schema.js';
import {
  enforceRateLimit,
  getText,
  getUserId,
  requireInputObject,
} from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const authorId = await getUserId(ctx);
  const title = getText(input, 'title', 100, 'MATERIAL_TITLE');
  const content = getText(input, 'content', 12000, 'MATERIAL_CONTENT');
  const category = typeof input.category === 'string' ? input.category.trim() : '';
  const keywords = typeof input.keywords === 'string' ? input.keywords.trim() : '';
  if (category.length > 40) {
    throw new EndpointError('Раздел не должен быть длиннее 40 символов.', { code: 'CATEGORY_TOO_LONG' });
  }
  if (keywords.length > 200) {
    throw new EndpointError('Ключевые слова не должны быть длиннее 200 символов.', { code: 'KEYWORDS_TOO_LONG' });
  }

  await enforceRateLimit('study-material', authorId, 5);
  const result = await db.run(
    `INSERT INTO forum_study_materials (title, category, keywords, content, author_id, status)
     VALUES (:title, :category, :keywords, :content, :authorId, 'pending')`,
    {
      ':title': title,
      ':category': category || null,
      ':keywords': keywords,
      ':content': content,
      ':authorId': authorId,
    },
  );
  return { id: result.lastInsertRowid, status: 'pending' };
}
