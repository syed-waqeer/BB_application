import type { Metadata } from "next";
import { AddOnsScreen } from "@/components/addons/AddOnsScreen";

export const metadata: Metadata = { title: "Add-ons | Business" };

export default function AddOnsPage() {
  return <AddOnsScreen />;
}
