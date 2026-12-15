import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { BudgetPage } from "./budget";

export const metadata = { title: "Budget" };

export default function Page() {
  return <Suspense fallback={<Spinner />}><BudgetPage /></Suspense>;
}
