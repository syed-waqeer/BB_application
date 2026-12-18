import type { Metadata } from "next";
import { DevicesScreen } from "@/components/devices/DevicesScreen";

export const metadata: Metadata = { title: "Devices | Business" };

export default function DevicesPage() {
  return <DevicesScreen />;
}
