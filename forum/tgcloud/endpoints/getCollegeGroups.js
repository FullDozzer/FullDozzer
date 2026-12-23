import { getUserId } from '../lib/forum.js';
import { COLLEGE_GROUPS } from '../lib/collegeGroups.js';

export default async function (_input, ctx) {
  await getUserId(ctx);
  return COLLEGE_GROUPS;
}
