import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { ListDetail } from "./list-detail";

export const metadata = { title: "List" };

export default function ListPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <ListDetail />
    </Suspense>
  );
}
