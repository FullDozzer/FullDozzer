import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { studyMaterials } from '../schema.js';
import {
  getPositiveId,
  getUserId,
  requireInputObject,
  requireRole,
  writeAudit,
} from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const reviewerId = await getUserId(ctx);
  await requireRole(reviewerId, ['owner', 'admin', 'moderator']);
  const materialId = getPositiveId(input, 'materialId', 'INVALID_MATERIAL_ID');
  const status = input.status;
  if (!['approved', 'rejected'].includes(status)) {
    throw new EndpointError('Выберите одобрение или отклонение.', { code: 'INVALID_MATERIAL_STATUS' });
  }

  const material = await db.select().from(studyMaterials)
    .where(and(eq(studyMaterials.id, materialId), eq(studyMaterials.status, 'pending')))
    .get();
  if (!material) {
    throw new EndpointError('Заявка уже рассмотрена или не найдена.', { code: 'MATERIAL_NOT_PENDING' });
  }
  await db.update(studyMaterials)
    .set({ status, reviewedBy: reviewerId, reviewedAt: new Date() })
    .where(and(eq(studyMaterials.id, materialId), eq(studyMaterials.status, 'pending')))
    .run();
  await writeAudit(
    reviewerId,
    materialId,
    'study_material',
    status === 'approved' ? 'approve_study_material' : 'reject_study_material',
    null,
    'pending',
    status,
  );
  return { id: materialId, status };
}
