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
 * ?companyIds=. Three sheets: Overview (fill-rate counts), Career Choice
 * Summary (frequency across Choice 1/2/3, free-text so near-duplicates like
 * "Doctor"/"MBBS" show as separate rows), Students (one row each).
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
      "Career Choice 1": r.career1 || "", "Career Choice 2": r.career2 || "", "Career Choice 3": r.career3 || "",
      "Preferred Study Location": r.preferredLocation || "",
      "Choices Filled": [r.career1, r.career2, r.career3].filter(Boolean).length,
    }))
    .sort((a, b) => b["Choices Filled"] - a["Choices Filled"]);

  const freq = new Map();
  for (const r of rows) {
    for (const c of [r.career1, r.career2, r.career3]) {
      const v = c?.trim();
      if (v) freq.set(v, (freq.get(v) || 0) + 1);
    }
  }
  const summaryRows = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([career, count]) => ({ "Career Choice": career, "Number of Students (across Choice 1/2/3)": count }));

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
