import { ANONYMOUS_AUTHOR, ConflictError, generatePublicId, type AuthUser, type CreatedIssue, type CreateIssueInput } from '@nitw/shared';
import { devBypass, type Config } from '../../shared/config';
import { encryptIdentity, reporterHmac, scopedPseudonym, sha256Hex } from '../../shared/escrow';
import { consume } from '../../shared/rate-limit';
import { verifyTurnstile } from '../../shared/turnstile';
import { publicUrlFor } from '../uploads/service';
import * as repo from './create-repository';
import { checkEvidence } from './evidence';
import { resolveReportLocation } from './location';

export const ISSUE_LIMIT = { limit: 10, windowS: 24 * 3600 }; // NFR-04
const ID_ATTEMPTS = 5;

export async function createIssue(config: Config, user: AuthUser, input: CreateIssueInput, ip?: string): Promise<CreatedIssue> {
  if (!devBypass(config)) await verifyTurnstile(input.turnstileToken, config.TURNSTILE_SECRET_KEY, ip);
  const hmac = await reporterHmac(user.id, config.ESCROW_ENCRYPTION_KEY);
  // Derived from (reporter, draft), so a replayed draft finds its first copy and two users never collide.
  const id = await sha256Hex(`${hmac}:${input.draftId}`);
  const existing = await replayed(config, id);
  if (existing) return existing;

  const location = resolveReportLocation(input);
  const files = await checkEvidence(config, await scopedPseudonym('upload', user.id, config.ESCROW_ENCRYPTION_KEY), input.media);
  await consume(config.DB, `issues:${await scopedPseudonym('quota', user.id, config.ESCROW_ENCRYPTION_KEY)}`, ISSUE_LIMIT);

  const anonymous = input.isPseudonymous;
  const authorLabel = anonymous ? ANONYMOUS_AUTHOR : ((await repo.findDisplayName(config.DB, user.id)) ?? 'Campus Member');
  const reportId = crypto.randomUUID();
  const [lng, lat] = input.point;
  const rows: Omit<repo.NewIssue, 'issue'> = {
    report: { id: reportId, issueId: id, authorUserId: user.id, isPseudonymous: anonymous, authorLabel, kind: 'initial_report', body: input.description, severityVote: input.severity },
    evidence: files.map((f) => ({
      issueId: id, reportId, storageKey: f.storageKey, publicUrl: f.publicUrl, mediaType: f.mediaType, phase: 'BEFORE' as const,
      bytes: f.bytes, width: f.width, height: f.height, redactedClientSide: f.mediaType.startsWith('image/'), lat, lng,
    })),
    history: { issueId: id, eventType: 'CREATED', toStatus: 'Open', actorRole: anonymous ? null : user.role, actorLabel: authorLabel },
    escrow: anonymous ? { reporterHmac: hmac, encryptedUserId: await encryptIdentity(user.id, hmac, config.ESCROW_ENCRYPTION_KEY) } : null,
  };
  const issue = {
    id, category: input.category, title: input.title, description: input.description, severity: input.severity, ...location,
    latitude: lat, longitude: lng, isPseudonymous: anonymous, primaryImageKey: files.find((f) => f.mediaType.startsWith('image/'))?.storageKey ?? null,
    creatorUserId: anonymous ? null : user.id, reporterHmac: anonymous ? hmac : null, lastObservedAt: new Date(),
  };

  for (let attempt = 1; ; attempt++) {
    const publicId = generatePublicId(location.zoneCode);
    try {
      await repo.insertIssue(config.DB, { ...rows, issue: { ...issue, publicId } });
      return { publicId, evidence: files.map((f) => f.publicUrl) };
    } catch (error) {
      const message = `${String(error)} ${String((error as Error).cause)}`;
      if (message.includes('issues.public_id') && attempt < ID_ATTEMPTS) continue;
      if (message.includes('issues.id')) {
        const winner = await replayed(config, id);
        if (winner) return winner;
        throw new ConflictError('This report is already being filed');
      }
      throw error;
    }
  }
}

async function replayed(config: Config, id: string): Promise<CreatedIssue | null> {
  const row = await repo.findIssueById(config.DB, id);
  if (!row) return null;
  const keys = await repo.findEvidenceKeys(config.DB, id);
  return { publicId: row.publicId, evidence: keys.map((k) => publicUrlFor(k.key)) };
}
