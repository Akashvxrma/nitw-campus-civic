// FR-09/FR-13/FR-14: the permanent issue page, with reporter identifiers stripped and media links minted per read.
import { ANONYMOUS_AUTHOR, NotFoundError, type AuthUser, type IssueDetail, type PublicIdZoneCode, type ViewerState } from '@nitw/shared';
import type { Config } from '../../shared/config';
import { issueVoterHmac, reporterHmac } from '../../shared/escrow';
import { allowedNext, canManage, isCreator, observeDenial, verifyDenial, type PolicyIssue } from '../../shared/issue-policy';
import { findLadder, toPublicContact } from '../../shared/db/contacts';
import { mediaUrl } from '../../shared/media-url';
import { slaOf } from '../../shared/sla-view';
import * as repo from './detail-repository';
import { locationNameOf } from './service';

type IssueRow = NonNullable<Awaited<ReturnType<typeof repo.findIssueByPublicId>>>['issue'];

/** Loads by public id; rejected (moderated-out) issues exist only for admins. */
export async function loadIssue(config: Config, publicId: string, user?: AuthUser) {
  const row = await repo.findIssueByPublicId(config.DB, publicId);
  if (!row || (row.issue.moderationState === 'rejected' && user?.role !== 'MODERATOR_ADMIN')) throw new NotFoundError('Issue not found');
  return row;
}

async function viewerState(config: Config, issue: IssueRow & PolicyIssue, user: AuthUser): Promise<ViewerState> {
  const key = config.ESCROW_ENCRYPTION_KEY;
  const creator = isCreator(issue, user.id, await reporterHmac(user.id, key));
  const [hasObserved, hasVoted] = await Promise.all([
    repo.hasCorroborated(config.DB, issue.id, await issueVoterHmac(user.id, issue.id, key)),
    repo.hasVoted(config.DB, issue.id, issue.resolutionCycle, user.id),
  ]);
  return {
    isCreator: creator,
    hasObserved,
    canObserve: !hasObserved && observeDenial(issue, user, creator) === null,
    hasVoted,
    canVerify: !hasVoted && verifyDenial(issue, user) === null,
    canManage: canManage(issue, user),
    allowedNext: allowedNext(issue, user),
  };
}

export async function getIssueDetail(config: Config, publicId: string, user?: AuthUser): Promise<IssueDetail> {
  const { issue, asset } = await loadIssue(config, publicId, user);
  const [evidence, reports, history, mergedIntoPublicId, ladder] = await Promise.all([
    repo.findEvidence(config.DB, issue.id),
    repo.findReports(config.DB, issue.id),
    repo.findHistory(config.DB, issue.id),
    issue.mergedIntoIssueId ? repo.findPublicId(config.DB, issue.mergedIntoIssueId) : null,
    findLadder(config.DB, issue.zoneCode, issue.category),
  ]);
  const initial = reports.find((r) => r.kind === 'initial_report');
  const ms = (d: Date | null) => d?.getTime() ?? null;
  const sla = slaOf(issue);
  return {
    publicId: issue.publicId, title: issue.title, description: issue.description, category: issue.category, severity: issue.severity,
    status: issue.status, zoneCode: issue.zoneCode as PublicIdZoneCode, osmAnchor: issue.osmAnchor, locationName: locationNameOf(asset),
    snapType: issue.snapType, floorLevel: issue.floorLevel, roomLabel: issue.roomLabel, latitude: issue.latitude, longitude: issue.longitude,
    authorDisplay: issue.isPseudonymous ? ANONYMOUS_AUTHOR : (initial?.authorLabel ?? 'Campus Member'),
    observationCount: issue.observationCount, verifiedCount: issue.verifiedCount, disputedCount: issue.disputedCount,
    reopenCount: issue.reopenCount, resolutionCycle: issue.resolutionCycle, verifiedResolved: issue.verifiedAt !== null && issue.status === 'Resolved',
    chronicReopen: issue.chronicReopen, pendingPhotoProof: issue.pendingPhotoProof, archiveReason: issue.archiveReason,
    escalationTier: issue.escalationTier, slaDueAt: ms(issue.slaDueAt), sla, ladder: ladder.map(toPublicContact),
    externalTicketRef: issue.externalTicketRef, waitingPartsEta: sla?.pausedUntil ? ms(issue.waitingPartsEta) : null, createdAt: issue.createdAt.getTime(), updatedAt: issue.updatedAt.getTime(),
    acknowledgedAt: ms(issue.acknowledgedAt), resolvedAt: ms(issue.resolvedAt), mergedIntoPublicId,
    evidence: await Promise.all(
      evidence.map(async (e) => ({ url: await mediaUrl(config, e.storageKey), phase: e.phase, mediaType: e.mediaType, width: e.width, height: e.height, createdAt: e.createdAt.getTime() })),
    ),
    reports: reports.map((r) => ({ ...r, createdAt: r.createdAt.getTime() })),
    history: history.map((h) => ({ ...h, createdAt: h.createdAt.getTime() })),
    viewer: user ? await viewerState(config, issue, user) : null,
  };
}
