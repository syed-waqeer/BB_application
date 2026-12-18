import type { Metadata } from "next";
import { YourDetailsScreen } from "@/components/checkout/YourDetailsScreen";

export const metadata: Metadata = { title: "Your details | Business" };

export default function Page() {
  return <YourDetailsScreen />;
}
