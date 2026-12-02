import type { Metadata } from "next";
import { ClassAdmin } from "@/components/admin/class-admin";

export const metadata: Metadata = { title: "Klassen verwalten" };

export default function ClassesPage() {
  return <ClassAdmin />;
}
