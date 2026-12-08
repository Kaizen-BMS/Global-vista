import { notFound } from "next/navigation";
import { getPublicCareerComparison } from "@/lib/modules/crm/actions/counsellingSessions";
import CareerComparisonTable from "@/components/crm/counselling/CareerComparisonTable";
import PrintReceiptButton from "@/components/crm/leads/PrintReceiptButton";

export async function generateMetadata({ params }) {
  const { token } = await params;
  try {
    const { leadName } = await getPublicCareerComparison(token);
    return { title: `Career Comparison — ${leadName}` };
  } catch {
    return { title: "Career Comparison" };
  }
}

export default async function PublicCareerComparisonPage({ params }) {
  const { token } = await params;
  let data;
  try { data = await getPublicCareerComparison(token); }
  catch { return notFound(); }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <div className="flex justify-end mb-4 print:hidden"><PrintReceiptButton /></div>
      <CareerComparisonTable comparison={data.comparison} generatedAt={data.generatedAt} leadName={data.leadName} />
    </div>
  );
}
