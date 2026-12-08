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

const ROW_LABELS = [
  "Qualification / Route",
  "Academic Requirements",
  "Suitability for this Student",
  "Entrance Exam(s)",
  "Duration",
  "Government Institutions (Punjab-first)",
  "Private Institutions",
  "Institutions Close to Home",
  "Approximate Cost",
  "Scholarships Available",
  "Starting Salary",
  "Employment Opportunities",
  "Self-Employment Opportunities",
  "Further Study Opportunities",
  "Key Challenges",
  "Alternative Entry Routes",
  "Preparation Required",
  "Counsellor's Recommendation",
];

function buildPrompt(careerChoices, studentContext) {
  const [c1, c2, c3] = careerChoices;
  const contextLines = Object.entries(studentContext)
    .filter(([, v]) => v)
    .map(([k, v]) => `- ${k}: ${v}`)
    .join("\n");

  return `You are a career counsellor's research assistant for a school in Punjab, India. A student has shortlisted exactly three career options after a counselling session: "${c1}", "${c2}", and "${c3}".

Student context:
${contextLines || "- (no additional context provided)"}

For EACH of the three careers, research in depth using live web search (do not rely on memorized/stale data — fees, entrance exam dates, and institution details change yearly):
- The qualification route and academic requirements (subjects/marks needed).
- Entrance exam(s), if any, with their typical timing and format.
- Duration of the course/training.
- Government institutions, prioritizing AFFORDABLE PUNJAB GOVERNMENT institutions first, then other government institutions in India.
- Private institution options.
- Institutions that would be close to home for a student from ${studentContext.district || "this student's district in Punjab"}, respecting their preferred study location ("${studentContext.preferredStudyLocation || "not specified"}").
- Approximate total cost of the course.
- Scholarships available (government and private) that this student could realistically apply for.
- Starting salary range after qualifying.
- Employment opportunities, self-employment opportunities, and further study opportunities.
- Key challenges a student typically faces pursuing this path.
- Alternative entry routes if the main route is missed.
- What specific preparation (coaching, subjects, exams) the student should start now.

Then produce ONE final comparison, suitable for printing and handing to the student and their parents, structured as rows that each compare all three careers side by side, using EXACTLY these ${ROW_LABELS.length} row labels in this exact order:
${ROW_LABELS.map((l, i) => `${i + 1}. ${l}`).join("\n")}

For "Suitability for this Student", judge fit against the student context given above (class, stream, predicted grade, previous year's percentage). For "Counsellor's Recommendation", give a short, honest, practical verdict per career (which student profile each suits best), not a single overall pick.

Respond with ONLY valid JSON, no markdown code fences, no commentary before or after, matching exactly this shape:
{"careers":["${c1}","${c2}","${c3}"],"rows":[{"label":"Qualification / Route","values":["...","...","..."]}, ... one entry per row label above, in order ...]}

Every "values" array must have exactly 3 strings, in the same order as "careers". Keep each value concise (2-4 sentences) but specific — real institution names, real numbers, not vague generalities.`;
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
 * built from the user's own prompt requirements: deep per-career research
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
