// The 4 pipeline stages every school's Students list and the Counselling
// module both read from — this is the single shared vocabulary that
// makes "a student's stage" and "what Counselling will let a counsellor
// do with them" the same thing instead of two independent systems. See
// docs/migrations/2026-12-15-standardize-counselling-stages.sql for the
// one-time rename that brought every existing school onto these exact
// names, and provisioning.js for how a new school is seeded with them.
export const COUNSELLING_STAGES = ["Introductory", "Micro Group Workshop", "Group Workshop 2", "1 to 1 Counselling"];

export const INTRODUCTORY_STAGE = COUNSELLING_STAGES[0];
export const MICRO_GROUP_STAGES = [COUNSELLING_STAGES[1], COUNSELLING_STAGES[2]];
export const INDIVIDUAL_STAGE = COUNSELLING_STAGES[3];

/**
 * Turns a raw "how many students currently sit on each stage" distribution
 * (one row per `leads.stage` value, including a null/not-started bucket —
 * exactly what `GROUP BY l.stage` returns) into the one shape that
 * actually behaves like a funnel: "reached this stage or further", which
 * only ever goes down as you move right.
 *
 * `leads.stage` is a single current snapshot value, never cumulative — a
 * student leaves "Introductory" the moment they advance, so plotting the
 * raw per-stage counts directly (as the Insights "Counselling Status
 * Funnel" chart used to) routinely shows a LATER stage with MORE students
 * than an earlier one, the moment most students have already moved past
 * that earlier stage. That's correct as a distribution, but reads as
 * obviously broken next to a "funnel" label and chart style, which every
 * reader expects to only shrink — this is what fixes that, not a label
 * change.
 */
export function toCumulativeStageFunnel(rows, totalStudents) {
  const countByStage = Object.fromEntries(rows.map((r) => [r.stage, Number(r.count)]));
  const notStarted = countByStage[null] || 0;
  let remaining = totalStudents - notStarted;
  const result = [{ stage: "Total Students", count: totalStudents }];
  for (const stage of COUNSELLING_STAGES) {
    result.push({ stage, count: remaining });
    remaining -= countByStage[stage] || 0;
  }
  return result;
}
