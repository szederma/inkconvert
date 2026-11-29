"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function GlobalError({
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
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: 'Georgia, "Times New Roman", serif',
          background: "#f3efe6",
          color: "#1f2a24",
        }}
      >
        <main style={{ maxWidth: 440, padding: "2rem 1.25rem" }}>
          <p style={{ margin: 0, fontSize: 12, letterSpacing: "0.16em", textTransform: "uppercase", opacity: 0.55 }}>
            Error
          </p>
          <h1 style={{ margin: "0.75rem 0 0", fontSize: "2rem", fontWeight: 600 }}>InkConvert hit a snag</h1>
          <p style={{ margin: "0.75rem 0 0", fontFamily: "system-ui, sans-serif", lineHeight: 1.5, opacity: 0.75 }}>
            The app couldn’t recover this screen. Try again; your account data is still safe.
          </p>
          <div style={{ marginTop: "1.75rem", display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => recover?.()}
              style={{
                border: 0,
                borderRadius: 999,
                padding: "0.7rem 1.15rem",
                background: "#1f4d3a",
                color: "#fff",
                fontFamily: "system-ui, sans-serif",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
            <Link
              href="/"
              style={{
                borderRadius: 999,
                padding: "0.7rem 1.15rem",
                border: "1px solid #cfc6b6",
                background: "#fff",
                color: "#1f2a24",
                fontFamily: "system-ui, sans-serif",
                fontWeight: 600,
                textDecoration: "none",
              }}
            >
              Home
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
