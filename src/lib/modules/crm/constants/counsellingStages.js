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
