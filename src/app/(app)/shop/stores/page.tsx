import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { StoresPage } from "./stores";

export const metadata = { title: "Stores" };

export default function Page() {
  return <Suspense fallback={<Spinner />}><StoresPage /></Suspense>;
}
