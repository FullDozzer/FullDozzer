import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { publicProfiles } from '../schema.js';
import { COLLEGE_GROUPS } from '../lib/collegeGroups.js';
import { getUserId, requireInputObject } from '../lib/forum.js';

export default async function (input, ctx) {
  requireInputObject(input);
  const userId = await getUserId(ctx);
  const groupId = input.groupId === null ? null : input.groupId;
  if (groupId !== null && (!Number.isSafeInteger(groupId)
    || !COLLEGE_GROUPS.some((group) => group.id === groupId))) {
    throw new EndpointError('Выберите группу из каталога колледжа.', { code: 'INVALID_GROUP' });
  }

  await db.update(publicProfiles)
    .set({ collegeGroupId: groupId })
    .where(eq(publicProfiles.userId, userId))
    .run();
  return {
    groupId,
    groupName: COLLEGE_GROUPS.find((group) => group.id === groupId)?.name || null,
  };
}
