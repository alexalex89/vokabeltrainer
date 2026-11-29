import type { Metadata } from "next";
import { AdminHome } from "@/components/admin/admin-home";

export const metadata: Metadata = { title: "Vokabeln verwalten" };

export default function AdminPage() {
  return <AdminHome />;
}
