import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { SettingsPage } from "./settings";

export const metadata = { title: "Preferences" };

export default function Page() {
  return <Suspense fallback={<Spinner />}><SettingsPage /></Suspense>;
}
