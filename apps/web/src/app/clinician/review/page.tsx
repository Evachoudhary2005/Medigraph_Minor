"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/ui";

export default function ReviewRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/clinician/ai-review");
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center gap-2.5 bg-canvas text-sm text-ink-muted">
      <Spinner className="h-4 w-4 text-accent" />
      Redirecting to AI review queue...
    </div>
  );
}
