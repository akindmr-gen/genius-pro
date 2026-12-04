"use client";
import { use } from "react";
import { OrgDetail } from "@/components/org-detail";
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <OrgDetail kind="merchants" id={use(params).id} />;
}
