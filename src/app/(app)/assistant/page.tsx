import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { AssistantChat } from "./assistant-chat";

export const metadata = { title: "Ask Cartwise" };

export default function AssistantPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <AssistantChat />
    </Suspense>
  );
}
