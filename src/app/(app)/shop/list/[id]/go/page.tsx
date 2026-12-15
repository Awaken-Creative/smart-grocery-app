import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { ShoppingMode } from "./shopping-mode";

export const metadata = { title: "Shopping" };

export default function ShoppingPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <ShoppingMode />
    </Suspense>
  );
}
