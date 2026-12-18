import type { Metadata } from "next";
import { PaymentScreen } from "@/components/checkout/PaymentScreen";

export const metadata: Metadata = { title: "Payment | Business" };

export default function Page() {
  return <PaymentScreen />;
}
