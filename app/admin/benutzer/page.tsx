import type { Metadata } from "next";
import { UserList } from "@/components/admin/user-list";

export const metadata: Metadata = { title: "Benutzer verwalten" };

export default function UsersPage() {
  return <UserList />;
}
