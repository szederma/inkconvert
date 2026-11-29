"use client";

import { useEffect } from "react";
import { StatusPage } from "@/components/StatusPage";

export default function AppError({
  error,
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset?: () => void;
  retry?: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const recover = retry ?? reset;

  return (
    <StatusPage
      code="Error"
      title="This page couldn’t load"
      lead="Something failed while opening this screen. Retry, or jump back to writing."
      primaryLabel="Try again"
      onPrimary={recover}
      secondaryHref="/create"
      secondaryLabel="Go to Write"
    />
  );
}
