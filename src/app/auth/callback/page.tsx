import { Suspense } from "react";
import { AuthCallback } from "./callback";

export default function CallbackPage() {
  return (
    <Suspense>
      <AuthCallback />
    </Suspense>
  );
}
