import { Home } from "@/components/home/home";
import { canManageRequest } from "@/lib/auth";

export default async function Page() {
  return <Home canManage={await canManageRequest()} />;
}
