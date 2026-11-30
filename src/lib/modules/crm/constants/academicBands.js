// The 8 academic performance bands schools already use for "Predicted
// Grade" (seeded as that custom field's select options in provisioning.js)
// — defined ONCE here so the seeded field, the per-subject grade dropdowns,
// and the Insights dashboard's percentage-bucketing logic can never drift
// apart. `min` is exclusive and `max` is inclusive except for the two
// explicit edge bands (D and E), matching the original labels' own wording
// ("Above 90%" = exclusive lower bound; "33% to 40%" and "Below 33%" are the
// only two bands written as inclusive/open on the low end instead).
export const ACADEMIC_BANDS = [
  { key: "A_PLUS", label: "A+ (Above 90%)", min: 90, max: 100 },
  { key: "A", label: "A (Above 80% to 90%)", min: 80, max: 90 },
  { key: "B_PLUS", label: "B+ (Above 70% to 80%)", min: 70, max: 80 },
  { key: "B", label: "B (Above 60% to 70%)", min: 60, max: 70 },
  { key: "C_PLUS", label: "C+ (Above 50% to 60%)", min: 50, max: 60 },
  { key: "C", label: "C (Above 40% to 50%)", min: 40, max: 50 },
  { key: "D", label: "D (33% to 40%)", min: 33, max: 40 },
  { key: "E", label: "E (Below 33%)", min: 0, max: 33 },
];

export const PREDICTED_GRADE_OPTIONS = ACADEMIC_BANDS.map((b) => b.label);

export const NOT_RECORDED_LABEL = "Not Recorded";

const NUMERIC_RE = /^\d+(\.\d+)?$/;

/** `null` for anything that isn't a plain number string (blank, "N/A", a
 * stray "%" sign, etc.) — never silently coerced to 0, which would
 * otherwise miscategorize garbage text as the lowest band ("E") instead of
 * genuinely "not recorded". */
export function bandForPercentage(rawValue) {
  const trimmed = String(rawValue ?? "").trim().replace(/%$/, "");
  if (!NUMERIC_RE.test(trimmed)) return null;
  const n = Number(trimmed);
  if (n < 0 || n > 100) return null;
  if (n >= 90) return ACADEMIC_BANDS[0];
  if (n > 80) return ACADEMIC_BANDS[1];
  if (n > 70) return ACADEMIC_BANDS[2];
  if (n > 60) return ACADEMIC_BANDS[3];
  if (n > 50) return ACADEMIC_BANDS[4];
  if (n > 40) return ACADEMIC_BANDS[5];
  if (n >= 33) return ACADEMIC_BANDS[6];
  return ACADEMIC_BANDS[7];
}

export function bandLabelForPercentage(rawValue) {
  return bandForPercentage(rawValue)?.label ?? NOT_RECORDED_LABEL;
}

/** 0 (E) .. 7 (A+), or -1 for an unrecognised/blank label — lets two grades
 * (e.g. previous vs predicted) be compared to see whether a student is
 * trending up, down, or flat. */
export function bandRank(label) {
  return ACADEMIC_BANDS.findIndex((b) => b.label === label);
}

/** Tallies `rows` into `{ [bandLabel]: count }` (plus "Not Recorded"),
 * using `extractLabel(row)` to get each row's already-known band label
 * (e.g. the raw `predicted_grade` string, already pre-banded) or
 * `extractPercentage(row)` to bucket a raw percentage value instead —
 * pass exactly one of the two. Returns an array (not a plain object) in
 * ACADEMIC_BANDS order plus a trailing "Not Recorded" entry, ready for
 * DistributionPie-style {label, count} charts. */
export function bucketStudentsByBand(rows, { extractLabel, extractPercentage } = {}) {
  const counts = new Map(PREDICTED_GRADE_OPTIONS.map((l) => [l, 0]));
  counts.set(NOT_RECORDED_LABEL, 0);
  for (const row of rows) {
    const label = extractPercentage ? bandLabelForPercentage(extractPercentage(row)) : (extractLabel(row) || NOT_RECORDED_LABEL);
    counts.set(counts.has(label) ? label : NOT_RECORDED_LABEL, (counts.get(counts.has(label) ? label : NOT_RECORDED_LABEL) || 0) + 1);
  }
  return [...counts.entries()].map(([label, count]) => ({ label, count }));
}
