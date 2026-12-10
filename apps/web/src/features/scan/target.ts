// What a scanned or typed code means. Only in-app routes come out: a sticker can never send anyone off-site.
import { isPublicId } from '@nitw/shared';
import { parseReportSearch, type ReportSearch } from '../report/search';

export type ScanTarget = { kind: 'issue'; publicId: string } | { kind: 'report'; search: ReportSearch } | null;

/**
 * Accepts a bare ID, an issue link (/i/<id>) or a fixed location sticker (/report?anchor=&floor=&room=).
 * Any host is accepted because tags may be printed for another deployment; only the path is used.
 */
export function scanTarget(text: string): ScanTarget {
  const raw = text.trim();
  if (isPublicId(raw.toUpperCase())) return { kind: 'issue', publicId: raw.toUpperCase() };
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const issue = /^\/i\/([^/]+)\/?$/.exec(url.pathname);
  if (issue) {
    const id = decodeURIComponent(issue[1]!).toUpperCase();
    return isPublicId(id) ? { kind: 'issue', publicId: id } : null;
  }
  if (url.pathname.replace(/\/$/, '') === '/report') {
    const search = parseReportSearch(Object.fromEntries(url.searchParams));
    return search.anchor ? { kind: 'report', search } : null;
  }
  return null;
}
