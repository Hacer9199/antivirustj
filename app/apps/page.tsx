import type { Metadata } from "next";
import AppsPageContent from "./apps-page-content";

export const metadata: Metadata = {
  title: "Барномаҳо | MAHMADALI SECURITY ULTIMATE",
  description: "Барномаҳои Android ва iOS бо боргирии расмӣ ва маълумоти версия.",
};

export default function AppsPage() {
  return <AppsPageContent />;
}
