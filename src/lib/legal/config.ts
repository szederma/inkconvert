/**
 * Everything the legal documents say about who runs InkConvert.
 * Values wrapped in [brackets] are placeholders: the legal pages show a warning until they are filled in.
 * Postal address is optional for an individual (personal) operator — contact is by email.
 */
export const OPERATOR = {
  /** Natural person who runs the service (GDPR "controller") — not a company. */
  name: "Mátyás Szederkényi",
  /**
   * Optional postal address. Leave "" for a personal project contacted by email only.
   * Companies should set a full street address.
   */
  address: "",
  /** Address for support, privacy and legal requests. */
  email: "matyas.szederkenyi@gmail.com",
  /** Company registration number — empty: personal / individual project. */
  registration: "",
  /** VAT or tax number — empty: no company / no VAT registration. */
  vatId: "",
  /** Country whose law governs the Terms. */
  country: "Hungary",
  /** Courts named in the Terms (consumers keep their home-country rights). */
  courts: "the competent courts of Hungary",
} as const;

/** Data protection authority for complaints in the operator's country. */
export const SUPERVISORY_AUTHORITY = {
  name: "Nemzeti Adatvédelmi és Információszabadság Hatóság (NAIH)",
  address: "Falk Miksa utca 9-11, 1055 Budapest, Hungary",
  url: "https://naih.hu",
} as const;

/** Companies that process personal data on our behalf. */
export const PROCESSORS = [
  {
    name: "Supabase, Inc.",
    role: "Database, file storage and sign-in (authentication)",
    location: "Servers in Frankfurt, Germany (EU)",
    url: "https://supabase.com/privacy",
  },
  {
    name: "Vercel Inc.",
    role: "Runs the website and the handwriting engine",
    location: "Primary serverless region: Washington, D.C., USA (iad1), plus a global edge network",
    url: "https://vercel.com/legal/privacy-policy",
  },
] as const;

/** Minimum age to create an account. */
export const MIN_AGE = 16;

/**
 * Bump a version whenever the document changes in substance.
 * Signed-in users are asked to accept the new version before they can keep using the app.
 */
export const LEGAL_DOCS = {
  terms: { version: "2026-11-29", effective: "29 November 2026", title: "Terms of Service", href: "/terms" },
  privacy: { version: "2026-11-29", effective: "29 November 2026", title: "Privacy Policy", href: "/privacy" },
} as const;

export type LegalDocId = keyof typeof LEGAL_DOCS;

export const LEGAL_DOC_IDS = Object.keys(LEGAL_DOCS) as LegalDocId[];

export function isPlaceholder(value: string) {
  return /^\[.*\]$/.test(value.trim());
}

/** True while any required operator detail still needs filling in. */
export function hasLegalPlaceholders() {
  return (
    [OPERATOR.name, OPERATOR.email].some(isPlaceholder) ||
    (OPERATOR.address.length > 0 && isPlaceholder(OPERATOR.address)) ||
    PROCESSORS.some((p) => isPlaceholder(p.name) || isPlaceholder(p.location))
  );
}
