import type { Metadata } from "next";
import { AuthorisationScreen } from "@/components/checkout/AuthorisationScreen";

export const metadata: Metadata = { title: "Authorisation | Business" };

export default function Page() {
  return <AuthorisationScreen />;
}
