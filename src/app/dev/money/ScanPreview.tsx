"use client";

import { ScanSheet } from "@/components/scan/ScanSheet";
import { OTHER_WEDDING_INVOICE, QUINTA_CONTRACT, QUINTA_INVOICE } from "@/lib/example/scans.ts";
import { DESTINATION, PEOPLE, SUPPLIERS, TODAY, WEDDING_DATE } from "@/lib/example/wedding.ts";

// The scan review with the example wedding's documents, already read. Saving does nothing here.
// `other` shows an invoice billed to a different wedding.
export function ScanPreview({ mode, other = false }: { mode: "scan" | "contract"; other?: boolean }) {
  const initial = [{
    ok: true as const, documentId: "00000000-0000-4000-8000-000000000001", mode,
    fileName: mode === "contract" ? "contrato-quinta-do-rio.pdf" : other ? "ivory-lane-invoice.pdf" : "fatura-quinta-do-rio.pdf",
    result: mode === "contract" ? QUINTA_CONTRACT : other ? OTHER_WEDDING_INVOICE : QUINTA_INVOICE, readsLeft: 99,
  }];
  return <ScanSheet open mode={mode} weddingId="example" destination={DESTINATION} today={TODAY} suppliers={SUPPLIERS}
    supplierName={mode === "contract" ? "Quinta do Rio" : null} initial={initial}
    wedding={{ names: "Ade & Sam", people: PEOPLE.filter((m) => m.role !== "planner").map((m) => m.name), destination: DESTINATION, weddingDate: WEDDING_DATE }} onClose={() => {}} onDone={() => {}} />;
}
