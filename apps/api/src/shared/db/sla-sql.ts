// SET fragment ending a WAITING_PARTS pause: the unused part of the extension is handed back.
// SQLite reads the old row in every SET expression. Numbered by position: each `?` is bound to `now`.
const UNUSED = 'MAX(COALESCE(sla_paused_until, 0) - ?, 0)';

export const releasePause = (now: number) => ({
  sql: `sla_started_at = sla_started_at - ${UNUSED}, sla_due_at = sla_due_at - ${UNUSED},
    sla_pause_total_days = sla_pause_total_days - CAST(${UNUSED} / 86400000 AS INTEGER),
    sla_paused_until = NULL, sla_pause_reason = NULL, waiting_parts_eta = NULL`,
  params: [now, now, now],
});
