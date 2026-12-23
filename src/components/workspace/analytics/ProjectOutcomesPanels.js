"use client";
import { PieChart, Pie, Cell, Tooltip, Legend, BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts";
import ChartCard from "@/components/shared/ChartCard";
import { PrintableSection } from "@/components/workspace/analytics/PrintSelectionContext";

const COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#ef4444", "#06b6d4", "#a855f7", "#ec4899", "#84cc16", "#64748b"];
const tooltipStyle = { background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 };
const legendStyle = { fontSize: 11 };

function BreakdownTable({ title, rows }) {
  if (!rows || !rows.length) return null;
  return (
    <div className="bg-card border border-border rounded-xl p-4 mb-4 overflow-x-auto print:overflow-visible print:break-inside-avoid">
      <p className="text-foreground font-medium mb-3">{title}</p>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-muted-foreground border-b border-border">
            <th className="py-2 pr-3">Group</th>
            <th className="py-2 pr-3">Total Students</th>
            <th className="py-2 pr-3">Joined Higher Education</th>
            <th className="py-2 pr-3">Result Recorded</th>
            <th className="py-2 pr-3">% Joined</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.group} className="border-b border-border/60">
              <td className="py-2 pr-3 text-foreground">{r.group}</td>
              <td className="py-2 pr-3 text-foreground tabular-nums">{r.total}</td>
              <td className="py-2 pr-3 text-muted-foreground tabular-nums">{r.joined}</td>
              <td className="py-2 pr-3 text-muted-foreground tabular-nums">{r.recorded}</td>
              <td className="py-2 pr-3 text-foreground tabular-nums">{r.joinedPct === null ? "—" : `${r.joinedPct}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function JoinedPctBars({ title, rows, dataKey = "group" }) {
  const hasData = rows && rows.some((r) => r.joinedPct !== null);
  return (
    <ChartCard
      title={title} data={rows} csvColumns={["group", "total", "joined", "recorded", "joinedPct"]}
      empty={!hasData} emptyLabel="No outcomes recorded yet"
      renderChart={() => (
        <BarChart data={rows} layout="vertical" margin={{ left: 24 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} opacity={0.2} />
          <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
          <YAxis type="category" dataKey={dataKey} width={120} tick={{ fontSize: 11 }} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${v}%`} />
          <Bar dataKey="joinedPct" radius={[0, 6, 6, 0]} fill={COLORS[1]} />
        </BarChart>
      )}
    />
  );
}

export default function ProjectOutcomesPanels({ stats, isOwner }) {
  return (
    <div>
      <PrintableSection sectionKey="udaanOutcomes">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mb-4 print:break-inside-avoid">
          <div className="bg-card border border-border rounded-xl p-3">
            <p className="text-muted-foreground text-xs mb-1">Total Students</p>
            <p className="text-foreground font-semibold text-lg">{stats.total}</p>
          </div>
          <div className="bg-card border border-border rounded-xl p-3">
            <p className="text-muted-foreground text-xs mb-1">Results Recorded</p>
            <p className="text-foreground font-semibold text-lg">{stats.recorded}</p>
          </div>
          <div className="bg-card border border-border rounded-xl p-3">
            <p className="text-muted-foreground text-xs mb-1">Joined Higher Education</p>
            <p className="text-foreground font-semibold text-lg">{stats.joined}</p>
          </div>
          <div className="bg-card border border-border rounded-xl p-3">
            <p className="text-muted-foreground text-xs mb-1">% Joined (of recorded)</p>
            <p className="text-foreground font-semibold text-lg">{stats.joinedPct === null ? "—" : `${stats.joinedPct}%`}</p>
          </div>
          <div className="bg-card border border-border rounded-xl p-3">
            <p className="text-muted-foreground text-xs mb-1">AI Career Comparisons Generated</p>
            <p className="text-foreground font-semibold text-lg">{stats.careerComparisonsGenerated ?? 0}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
          <ChartCard
            title="Overall Outcome" data={stats.byOutcome} csvColumns={["label", "count"]}
            empty={!stats.byOutcome.some((d) => d.count > 0)} emptyLabel="No outcomes recorded yet"
            renderChart={({ fullscreen }) => (
              <PieChart>
                <Pie data={stats.byOutcome} dataKey="count" nameKey="label" innerRadius={fullscreen ? 90 : 48} outerRadius={fullscreen ? 150 : 76} paddingAngle={2}>
                  {stats.byOutcome.map((entry, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={legendStyle} />
              </PieChart>
            )}
          />
          <JoinedPctBars title="% Joined by Gender" rows={stats.byGender} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
          <JoinedPctBars title="% Joined by Stream" rows={stats.byStream} />
          {isOwner && stats.bySchool && <JoinedPctBars title="% Joined by School" rows={stats.bySchool} />}
        </div>

        <BreakdownTable title="Outcomes by Gender" rows={stats.byGender} />
        <BreakdownTable title="Outcomes by Stream" rows={stats.byStream} />
        {isOwner && <BreakdownTable title="Outcomes by School" rows={stats.bySchool} />}
      </PrintableSection>
    </div>
  );
}
