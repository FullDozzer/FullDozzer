import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { sections } from '../schema.js';
import { getUserId, requireInputObject, requireRole, writeAudit } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin']);
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const description = typeof input.description === 'string' ? input.description.trim() : null;
  const sortOrder = Number.isSafeInteger(input.sortOrder) ? input.sortOrder : 0;
  if (name.length < 2 || name.length > 40) throw new EndpointError('Название раздела должно содержать от 2 до 40 символов.', { code: 'INVALID_SECTION' });
  if (description && description.length > 200) throw new EndpointError('Описание раздела слишком длинное.', { code: 'SECTION_DESCRIPTION_TOO_LONG' });
  const existing = await db.select().from(sections).where(eq(sections.name, name)).get();
  if (existing) throw new EndpointError('Раздел уже существует.', { code: 'SECTION_EXISTS' });
  const result = await db.run(
    `INSERT INTO forum_sections (name, description, sort_order, active) VALUES (:name, :description, :sortOrder, 1)`,
    { ':name': name, ':description': description, ':sortOrder': sortOrder },
  );
  await writeAudit(actorId, result.lastInsertRowid, 'section', 'create_section', input.reason || null, null, name);
  return { id: result.lastInsertRowid, name, description, sortOrder, active: true };
}
