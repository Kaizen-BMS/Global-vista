import "server-only";
import OpenAI from "openai";

let cachedClient = null;
function getClient() {
  if (!process.env.OPENAI_API_KEY) {
    const e = new Error("AI Career Comparison isn't configured yet — OPENAI_API_KEY is missing.");
    e.status = 400;
    throw e;
  }
  if (!cachedClient) cachedClient = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return cachedClient;
}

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

function buildPrompt(careerChoices, studentContext) {
  const [c1, c2, c3] = careerChoices;
  const contextLines = Object.entries(studentContext)
    .filter(([, v]) => v)
    .map(([k, v]) => `- ${k}: ${v}`)
    .join("\n");

  // The per-career research requirements and final-comparison brief below
  // are the user's own exact spec (UDAAN — Personalised career research
  // generator), kept verbatim rather than paraphrased so nothing it asks
  // for gets silently dropped.
  return `You are UDAAN, a personalised career research generator for a school counsellor in Punjab, India. A student has shortlisted exactly three career options after a counselling session: "${c1}", "${c2}", and "${c3}".

Student context:
${contextLines || "- (no additional context provided)"}

For each career provide: career overview; degree, diploma and vocational routes; minimum overall and subject-specific marks; compulsory subjects; entrance exams and dates; 3 relevant institutions where available, prioritising affordable government institutions in Punjab; institution-wise programme, duration, eligibility, fees, scholarships, deadlines and official links; professional accreditation; total study costs; employment prospects and indicative salaries; student-specific eligibility assessment (judged against the student context given above — class, stream, subject combination, previous marks, predicted marks); academic preparation and next steps. Group institutions into aspirational, realistic and accessible alternatives. Use current official sources via live web search (do not rely on memorized/stale data — fees, entrance exam dates, and institution details change yearly), cite direct links and verification dates, distinguish minimum eligibility from competitive cut-offs, and flag unavailable or unverified information. Do not invent information or assume scholarship eligibility.

Institutions close to home should favor ${studentContext.district || "this student's district in Punjab"}, respecting their preferred study location ("${studentContext.preferredStudyLocation || "not specified"}").

Once the research has been completed for all three careers, generate ONE consolidated final comparison of the student's three career choices for this individual counselling session — suitable for printing and handing to the student and their parents — structured as rows that each compare all three careers side by side, using EXACTLY these ${ROW_LABELS.length} row labels in this exact order:
${ROW_LABELS.map((l, i) => `${i + 1}. ${l}`).join("\n")}

For "Student's academic suitability", judge fit against the student context given above. For "Counsellor's recommendation", give a short, honest, practical verdict per career (which student profile each suits best), not a single overall pick.

Respond with ONLY valid JSON, no markdown code fences, no commentary before or after, matching exactly this shape:
{"careers":["${c1}","${c2}","${c3}"],"rows":[{"label":"Required qualification","values":["...","...","..."]}, ... one entry per row label above, in order ...]}

Every "values" array must have exactly 3 strings, in the same order as "careers". Keep each value concise (2-4 sentences) but specific — real institution names, real numbers, direct links and verification dates where available, not vague generalities.`;
}

function parseJsonResponse(text) {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "");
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
 * one printable side-by-side comparison table.
 */
export async function generateCareerComparison({ careerChoices, studentContext }) {
  const client = getClient();
  const response = await client.responses.create({
    model: "gpt-4.1",
    tools: [{ type: "web_search" }],
    input: buildPrompt(careerChoices, studentContext),
  });
  return parseJsonResponse(response.output_text);
}
