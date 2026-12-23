import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { sections } from '../schema.js';
import { getPositiveId, getUserId, requireInputObject, requireRole, writeAudit } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const actorId = await getUserId(ctx);
  await requireRole(actorId, ['owner', 'admin']);
  const sectionId = getPositiveId(input, 'sectionId');
  const section = await db.select().from(sections).where(eq(sections.id, sectionId)).get();
  if (!section) throw new EndpointError('Раздел не найден.', { code: 'SECTION_NOT_FOUND' });
  const name = typeof input.name === 'string' ? input.name.trim() : section.name;
  const description = typeof input.description === 'string' ? input.description.trim() : section.description;
  const sortOrder = Number.isSafeInteger(input.sortOrder) ? input.sortOrder : section.sortOrder;
  const active = typeof input.active === 'boolean' ? (input.active ? 1 : 0) : section.active;
  if (name.length < 2 || name.length > 40) throw new EndpointError('Некорректное название раздела.', { code: 'INVALID_SECTION' });
  await db.update(sections).set({ name, description, sortOrder, active })
    .where(eq(sections.id, sectionId)).run();
  await writeAudit(actorId, sectionId, 'section', 'update_section', input.reason || null, section.name, name);
  return { id: sectionId, name, description, sortOrder, active: Boolean(active) };
}
