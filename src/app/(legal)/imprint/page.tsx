import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument, type LegalSection } from "@/components/legal/LegalDocument";
import { OPERATOR, PROCESSORS } from "@/lib/legal/config";

export const metadata: Metadata = {
  title: "Legal notice · InkConvert",
  description: "Who provides InkConvert and how to reach us.",
};

const sections: LegalSection[] = [
  {
    id: "provider",
    title: "Service provider",
    body: (
      <>
        <p>
          <strong>{OPERATOR.name}</strong>
          <br />
          Individual operator based in {OPERATOR.country}
          {OPERATOR.address ? (
            <>
              <br />
              {OPERATOR.address}
            </>
          ) : null}
        </p>
        <p>
          Email: <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>
          {OPERATOR.registration ? (
            <>
              <br />
              Registration number: {OPERATOR.registration}
            </>
          ) : null}
          {OPERATOR.vatId ? (
            <>
              <br />
              VAT / tax number: {OPERATOR.vatId}
            </>
          ) : null}
        </p>
      </>
    ),
  },
  {
    id: "hosting",
    title: "Hosting",
    body: (
      <ul>
        {PROCESSORS.map((p) => (
          <li key={p.name}>
            <strong>{p.name}</strong>: {p.role.charAt(0).toLowerCase() + p.role.slice(1)}. {p.location}.
          </li>
        ))}
      </ul>
    ),
  },
  {
    id: "trademarks",
    title: "Trademarks",
    body: (
      <p>
        GoodNotes is a trademark of its owner. InkConvert is an independent product and is not affiliated with,
        endorsed by or sponsored by GoodNotes. Other names may be trademarks of their respective owners.
      </p>
    ),
  },
  {
    id: "documents",
    title: "Terms and privacy",
    body: (
      <p>
        Use of InkConvert is governed by our <Link href="/terms">Terms of Service</Link>. How we handle personal
        data is described in our <Link href="/privacy">Privacy Policy</Link>.
      </p>
    ),
  },
];

export default function ImprintPage() {
  return <LegalDocument href="/imprint" title="Legal notice" sections={sections} />;
}
