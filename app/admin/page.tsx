import type { Metadata } from "next";
import AdminPanel from "./admin-panel";

export const metadata: Metadata = {
  title: "Панели админ | MAHMADALI SECURITY ULTIMATE",
  description: "Идоракунии хусусии файлҳои MAHMADALI SECURITY ULTIMATE.",
};

export default function AdminPage() {
  return <AdminPanel />;
}
