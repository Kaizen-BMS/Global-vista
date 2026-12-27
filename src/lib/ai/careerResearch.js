import "server-only";
import { GoogleGenAI } from "@google/genai";

let cachedClient = null;
function getClient() {
  if (!process.env.GEMINI_API_KEY) {
    const e = new Error("AI Career Comparison isn't configured yet — GEMINI_API_KEY is missing.");
    e.status = 400;
    throw e;
  }
  if (!cachedClient) cachedClient = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return cachedClient;
}

// Overridable via env in case the free-tier model available on a given
// AI Studio account differs from this default — no code change needed.
const MODEL = process.env.GEMINI_MODEL || "gemini-4-hydrogen";

// Exact wording and order the user specified for the final comparison
// table — keep this list in sync with that spec, not a paraphrase of it.
const ROW_LABELS = [
  "Required qualification",
  "Minimum academic requirements",
  "Student's academic suitability",
  "Entrance examination",
  "Duration of study",
  "Recommended government institutions",
  "Recommended private institutions",
  "Institutions close to home",
  "Estimated total education cost",
  "Potential scholarships",
  "Indicative starting salary",
  "Employment opportunities",
  "Self-employment opportunities",
  "Further study opportunities",
  "Key challenges",
  "Alternative entry routes",
  "Preparation required",
  "Counsellor's recommendation",
];

function buildContextLines(studentContext) {
  const lines = Object.entries(studentContext)
    .filter(([, v]) => v)
    .map(([k, v]) => `- ${k}: ${v}`)
    .join("\n");
  return lines || "- (no additional context provided)";
}

// Call 1: deep, web-search-grounded research on all three careers — kept as
// its own plain-text call (no response schema) since grounding and strict
// structured output aren't guaranteed to compose on every Gemini model/tier.
function buildResearchPrompt(careerChoices, studentContext) {
  const [c1, c2, c3] = careerChoices;
  return `You are UDAAN, a personalised career research generator for a school counsellor in Punjab, India. A student has shortlisted exactly three career options after a counselling session: "${c1}", "${c2}", and "${c3}".

Student context:
${buildContextLines(studentContext)}

For each career provide: career overview; degree, diploma and vocational routes; minimum overall and subject-specific marks; compulsory subjects; entrance exams and dates; 3 relevant institutions where available, prioritising affordable government institutions in Punjab; institution-wise programme, duration, eligibility, fees, scholarships, deadlines and official links; professional accreditation; total study costs; employment prospects and indicative salaries; student-specific eligibility assessment (judged against the student context given above — class, stream, subject combination, previous marks, predicted marks); academic preparation and next steps. Group institutions into aspirational, realistic and accessible alternatives. Use current official sources via live web search (do not rely on memorized/stale data — fees, entrance exam dates, and institution details change yearly), cite direct links and verification dates, distinguish minimum eligibility from competitive cut-offs, and flag unavailable or unverified information. Do not invent information or assume scholarship eligibility.

Institutions close to home should favor ${studentContext.district || "this student's district in Punjab"}, respecting their preferred study location ("${studentContext.preferredStudyLocation || "not specified"}").

Write up your detailed findings for all three careers now, in plain text, with sources/links and verification dates for every fact that could go stale. Do not produce the comparison table yet — that will be requested separately.`;
}

// Call 2: no search tool, strict JSON schema — turns call 1's research into
// the single consolidated, printable comparison table the counsellor hands
// to the student and parents.
function buildTablePrompt(researchNotes, careerChoices, studentContext) {
  const [c1, c2, c3] = careerChoices;
  return `Here are research notes on three career options for a student in Punjab, India: "${c1}", "${c2}", and "${c3}".

Research notes:
${researchNotes}

Student context:
${buildContextLines(studentContext)}

Generate ONE consolidated final comparison of these three career choices for this individual counselling session — suitable for printing and handing to the student and their parents — structured as rows that each compare all three careers side by side, using EXACTLY these ${ROW_LABELS.length} row labels in this exact order:
${ROW_LABELS.map((l, i) => `${i + 1}. ${l}`).join("\n")}

For "Student's academic suitability", judge fit against the student context given above. For "Counsellor's recommendation", give a short, honest, practical verdict per career (which student profile each suits best), not a single overall pick.

Every "values" array must have exactly 3 strings, in the same order as the careers (${c1}, ${c2}, ${c3}). Keep each value concise (2-4 sentences) but specific — real institution names, real numbers, direct links and verification dates where available (carried over from the research notes), not vague generalities. Base every answer only on the research notes above — do not invent facts beyond them.`;
}

const COMPARISON_SCHEMA = {
  type: "object",
  properties: {
    careers: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 3 },
    rows: {
      type: "array",
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          values: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 3 },
        },
        required: ["label", "values"],
      },
    },
  },
  required: ["careers", "rows"],
};

function parseJsonResponse(text) {
  const cleaned = (text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "");
  let parsed;
  try { parsed = JSON.parse(cleaned); }
  catch { const e = new Error("The AI returned an unexpected response. Please try again."); e.status = 502; throw e; }
  if (!Array.isArray(parsed.careers) || parsed.careers.length !== 3 || !Array.isArray(parsed.rows)) {
    const e = new Error("The AI returned an incomplete comparison. Please try again.");
    e.status = 502;
    throw e;
  }
  return parsed;
}

/**
 * Runs the Individual Counselling "AI Career Comparison" — grounded in
 * live web search (never training-data-stale entrance-exam dates/fees),
 * built from the user's own UDAAN prompt spec: deep per-career research
 * prioritizing affordable Punjab government institutions, culminating in
 * one printable side-by-side comparison table. Two calls: the first does
 * the web-search-grounded research, the second turns it into the strict
 * JSON table shape the rest of the app expects.
 */
export async function generateCareerComparison({ careerChoices, studentContext }) {
  const client = getClient();

  const research = await client.interactions.create({
    model: MODEL,
    input: buildResearchPrompt(careerChoices, studentContext),
    tools: [{ type: "google_search" }],
  });

  const table = await client.interactions.create({
    model: MODEL,
    input: buildTablePrompt(research.output_text, careerChoices, studentContext),
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: COMPARISON_SCHEMA,
    },
  });

  return parseJsonResponse(table.output_text);
}
