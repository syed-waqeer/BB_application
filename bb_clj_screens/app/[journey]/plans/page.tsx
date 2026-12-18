import type { Metadata } from "next";
import { PackagesScreen } from "@/components/plans/PackagesScreen";

export const metadata: Metadata = { title: "Packages | Business" };

export default function PlansPage() {
  return <PackagesScreen />;
}
