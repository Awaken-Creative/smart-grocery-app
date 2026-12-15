import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { MealPlanner } from "./meal-planner";

export const metadata = { title: "Meal Plan" };

export default function PlanPage() {
  return <Suspense fallback={<Spinner />}><MealPlanner /></Suspense>;
}
