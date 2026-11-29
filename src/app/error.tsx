"use client";

import { useEffect } from "react";
import { StatusPage } from "@/components/StatusPage";

export default function GlobalSegmentError({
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
      title="Something went wrong"
      lead="This screen couldn’t load. Your handwriting and account are safe. Try again, or go home."
      primaryLabel="Try again"
      onPrimary={recover}
      secondaryHref="/"
      secondaryLabel="Home"
    />
  );
}
