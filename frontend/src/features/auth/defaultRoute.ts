import { ROUTES } from '../../routes/paths';
import type { AuthUser } from './AuthContext';

export function defaultRouteForUser(user: Pick<AuthUser, 'role' | 'permissions'>): string {
  const journalDefaultRoles = ['WAREHOUSE_ACCOUNTANT', 'GENERAL_ACCOUNTANT'];
  if (journalDefaultRoles.includes(user.role) && user.permissions.includes('journal:view')) {
    return ROUTES.journal;
  }
  return ROUTES.dashboard;
}
