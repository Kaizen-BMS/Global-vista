import * as XLSX from "xlsx";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/helpers/permissions";
import { forbidden, withErrorHandling } from "@/lib/helpers/response";
import { getAggregatedCareerChoicesReport } from "@/lib/actions/companySwitch";
import { getSettingsByGroup } from "@/lib/actions/settings";
import { formatDate } from "@/lib/helpers/dateFormat";

/**
 * Always-current Career Choices Excel — GVE's Counselling page, right next
 * to the Session Media download, same per-school/all-schools selection via
 * ?companyIds=. Four sheets: Overview (fill-rate counts), Career Choice
 * Summary (frequency across Choice 1/2/3, free-text so near-duplicates like
 * "Doctor"/"MBBS" show as separate rows), Top Choices by Class (same careers
 * ranked, split 11th vs 12th vs Not Set), Students (one row each).
 */
export const GET = withErrorHandling(async (request) => {
  const session = await getSession();
  if (!(await can(session, "workshops.manage"))) return forbidden();

  const companyIdsParam = new URL(request.url).searchParams.get("companyIds");
  const companyIds = companyIdsParam ? companyIdsParam.split(",").map(Number).filter(Boolean) : null;
  const rows = await getAggregatedCareerChoicesReport(session, { companyIds });

  const studentRows = rows
    .map((r) => ({
      School: r.schoolName, "Student Name": r.studentName, Class: r.class_ || "", Stream: r.stream || "",
      "Predicted Grade": r.predictedGrade || "",
      "Career Choice 1": r.career1 || "", "Career Choice 2": r.career2 || "", "Career Choice 3": r.career3 || "",
      "Preferred Study Location": r.preferredLocation || "",
      "Choices Filled": [r.career1, r.career2, r.career3].filter(Boolean).length,
    }))
    .sort((a, b) => b["Choices Filled"] - a["Choices Filled"]);

  // Keyed by the career name so each row below stays a one-career summary —
  // the per-student names ride along as a joined list rather than exploding
  // into one row per student, which would turn this into the Students sheet.
  // byClass also tracks each career's count split by the student's own
  // Class (11th/12th/Not Set) for the "which class wants what" breakdown.
  const freq = new Map();
  for (const r of rows) {
    const classLabel = r.class_ || "Not Set";
    for (const c of [r.career1, r.career2, r.career3]) {
      const v = c?.trim();
      if (!v) continue;
      if (!freq.has(v)) freq.set(v, { count: 0, students: [], byClass: {} });
      const entry = freq.get(v);
      entry.count++;
      entry.students.push(`${r.studentName} (${r.schoolName})`);
      entry.byClass[classLabel] = (entry.byClass[classLabel] || 0) + 1;
    }
  }
  const sortedCareers = [...freq.entries()].sort((a, b) => b[1].count - a[1].count);

  const summaryRows = sortedCareers.map(([career, { count, students }]) => ({
    "Career Choice": career,
    "Number of Students (across Choice 1/2/3)": count,
    "Students": students.join(", "),
  }));

  const classByCareerRows = sortedCareers.map(([career, { count, byClass }], i) => ({
    Rank: i + 1,
    "Career Choice": career,
    "Class 11th": byClass["11th"] || 0,
    "Class 12th": byClass["12th"] || 0,
    "Class Not Set": byClass["Not Set"] || 0,
    "Total Students": count,
  }));

  const totalStudents = rows.length;
  const filledAtLeastOne = rows.filter((r) => r.career1 || r.career2 || r.career3).length;
  const filledAllThree = rows.filter((r) => r.career1 && r.career2 && r.career3).length;
  const overviewRows = [
    { Metric: "Total students", Value: totalStudents },
    { Metric: "Filled at least 1 career choice", Value: filledAtLeastOne },
    { Metric: "Filled all 3 career choices", Value: filledAllThree },
    { Metric: "Filled 0 career choices", Value: totalStudents - filledAtLeastOne },
    { Metric: "Distinct career choices named", Value: freq.size },
  ];

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(overviewRows), "Overview");
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(summaryRows), "Career Choice Summary");
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(classByCareerRows), "Top Choices by Class");
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(studentRows), "Students");
  const buffer = XLSX.write(book, { type: "buffer", bookType: "xlsx" });

  const systemSettings = await getSettingsByGroup(session, "system");
  const filename = `career-choices-${formatDate(new Date(), systemSettings.timezone || "UTC").replace(/[, ]+/g, "-")}.xlsx`;
  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
});
