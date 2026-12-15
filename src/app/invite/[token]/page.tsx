import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { AcceptInvite } from "./accept";

export const metadata = { title: "Join a household" };

export default function InvitePage() {
  return (
    <Suspense fallback={<Spinner />}>
      <AcceptInvite />
    </Suspense>
  );
}
