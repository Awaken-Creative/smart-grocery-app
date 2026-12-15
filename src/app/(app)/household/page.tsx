import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { HouseholdPage } from "./household";

export const metadata = { title: "Household" };

export default function Page() {
  return <Suspense fallback={<Spinner />}><HouseholdPage /></Suspense>;
}
