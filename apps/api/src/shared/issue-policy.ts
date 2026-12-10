// Who may do what to an issue (FR-12, FR-14, FR-16). Pure: shared by the detail view, observe and lifecycle.
import { ConflictError, ForbiddenError, TRANSITIONS, type AppError, type AuthUser, type IssueStatus, type UserRole } from '@nitw/shared';
import { inResolverScope } from './auth';

export type PolicyIssue = {
  status: IssueStatus;
  zoneCode: string;
  category: string;
  creatorUserId: string | null;
  reporterHmac: string | null;
  resolvedByUserId: string | null;
  mergedIntoIssueId: string | null;
};

/** The reporter, named (creator_user_id) or pseudonymous (issues.reporter_hmac holds their global HMAC). */
export const isCreator = (issue: PolicyIssue, userId: string, globalHmac: string) =>
  issue.creatorUserId === userId || (issue.reporterHmac !== null && issue.reporterHmac === globalHmac);

/** FR-12 "other than the active assignee": the resolvers scoped to this zone and category. */
export const isAssignee = (issue: PolicyIssue, user: AuthUser) => user.role === 'RESOLVER' && inResolverScope(user, issue.zoneCode, issue.category);

export const canManage = (issue: PolicyIssue, user: AuthUser) => inResolverScope(user, issue.zoneCode, issue.category);
export const allowedNext = (issue: PolicyIssue, user: AuthUser): IssueStatus[] => (canManage(issue, user) ? [...TRANSITIONS[issue.status]] : []);

export function observeDenial(issue: PolicyIssue, user: AuthUser, creator: boolean): AppError | null {
  if (issue.mergedIntoIssueId) return new ConflictError('This issue was merged into another one');
  if (issue.status === 'Archived') return new ConflictError('This issue is archived');
  if (issue.status === 'Resolved') return new ConflictError('It is marked resolved: use "Still broken" if it is not fixed');
  if (creator) return new ConflictError('You reported this issue, so your report already counts');
  if (isAssignee(issue, user)) return new ForbiddenError('Assigned resolvers cannot corroborate issues in their own queue');
  return null;
}

/** FR-16: community members only, and never whoever resolved the current cycle. */
export const VERIFIER_ROLES: readonly UserRole[] = ['STUDENT', 'FACULTY_STAFF'];
export function verifyDenial(issue: PolicyIssue, user: AuthUser): AppError | null {
  if (issue.resolvedByUserId === user.id) return new ForbiddenError('You resolved this issue, so someone else must verify it');
  if (!VERIFIER_ROLES.includes(user.role)) return new ForbiddenError('Only students and staff verify fixes');
  if (issue.status !== 'Resolved') return new ConflictError('Only a resolved issue can be verified');
  return null;
}
