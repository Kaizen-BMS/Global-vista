export default function CareerComparisonTable({ comparison, generatedAt, leadName }) {
  return (
    <div className="bg-white text-black rounded-xl border border-border shadow-sm p-6 print:shadow-none print:border-0 overflow-x-auto">
      <div className="mb-4">
        <p className="font-semibold text-lg">Career Comparison{leadName ? ` — ${leadName}` : ""}</p>
        {generatedAt && <p className="text-neutral-500 text-xs">Generated {new Date(generatedAt).toLocaleString()}</p>}
      </div>
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr>
            <th className="text-left p-2 border border-neutral-200 bg-neutral-50 w-48">&nbsp;</th>
            {comparison.careers.map((c) => (
              <th key={c} className="text-left p-2 border border-neutral-200 bg-neutral-50 font-semibold">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {comparison.rows.map((row) => (
            <tr key={row.label}>
              <td className="p-2 border border-neutral-200 font-medium align-top">{row.label}</td>
              {row.values.map((v, i) => (
                <td key={i} className="p-2 border border-neutral-200 align-top whitespace-pre-wrap">{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
