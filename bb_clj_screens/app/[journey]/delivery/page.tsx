import type { Metadata } from "next";
import { DeliveryScreen } from "@/components/checkout/DeliveryScreen";

export const metadata: Metadata = { title: "Delivery & setup | Business" };

export default function Page() {
  return <DeliveryScreen />;
}
