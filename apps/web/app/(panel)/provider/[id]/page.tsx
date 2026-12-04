"use client";
import { use } from "react";
import { OrgDetail } from "@/components/org-detail";
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <OrgDetail kind="providers" id={use(params).id} />;
}
