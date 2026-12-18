import { notFound } from "next/navigation";
import { JourneyProvider } from "@/components/JourneyProvider";
import { isJourneyId } from "@/lib/journey";

/** /order/dv/... = Digital Voice, /order/bb/... = Business Broadband. Same screens, journey-specific data. */
export default async function JourneyLayout({ children, params }: LayoutProps<"/[journey]">) {
  const { journey } = await params;
  if (!isJourneyId(journey)) notFound();
  return <JourneyProvider id={journey}>{children}</JourneyProvider>;
}
