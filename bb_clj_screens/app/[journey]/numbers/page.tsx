import type { Metadata } from "next";
import { NumbersScreen } from "@/components/numbers/NumbersScreen";

export const metadata: Metadata = { title: "Numbers | Business" };

export default function NumbersPage() {
  return <NumbersScreen />;
}
