import type { Metadata } from "next";
import { StatsView } from "@/components/stats/stats-view";

export const metadata: Metadata = { title: "Statistik" };

export default function StatistikPage() {
  return <StatsView />;
}
