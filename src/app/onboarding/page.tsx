import { Suspense } from "react";
import { Onboarding } from "./onboarding";

export const metadata = { title: "Get started" };

export default function OnboardingPage() {
  return (
    <Suspense>
      <Onboarding />
    </Suspense>
  );
}
