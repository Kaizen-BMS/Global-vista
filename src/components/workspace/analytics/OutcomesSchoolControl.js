"use client";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import MultiSchoolSelect from "@/components/workspace/analytics/MultiSchoolSelect";

export default function OutcomesSchoolControl({ isOwner = false, schools = [] }) {
  if (!isOwner) return null;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function setSchoolIds(ids) {
    const params = new URLSearchParams(searchParams.toString());
    if (ids.length) params.set("schoolIds", ids.join(","));
    else params.delete("schoolIds");
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <div className="flex items-center gap-2 mb-5">
      <MultiSchoolSelect schools={schools} selectedIds={(searchParams.get("schoolIds") || "").split(",").filter(Boolean)} onChange={setSchoolIds} />
    </div>
  );
}
