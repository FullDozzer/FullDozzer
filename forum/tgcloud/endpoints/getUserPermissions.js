import { getRole, getUserId } from '../lib/forum.js';

export default async function (_input, ctx) {
  const userId = await getUserId(ctx);
  const role = await getRole(userId);
  const canModerate = ['owner', 'admin', 'moderator'].includes(role);
  const canAdministrate = ['owner', 'admin'].includes(role);
  return {
    role,
    canModerate,
    canAdministrate,
    canManageRoles: role === 'owner' || role === 'admin',
    canManagePrefixes: role === 'owner' || role === 'admin' || role === 'moderator',
    canViewAudit: role === 'owner' || role === 'admin',
  };
}
