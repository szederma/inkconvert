import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument, type LegalSection } from "@/components/legal/LegalDocument";
import { LEGAL_DOCS, MIN_AGE, OPERATOR, PROCESSORS, SUPERVISORY_AUTHORITY } from "@/lib/legal/config";

export const metadata: Metadata = {
  title: "Privacy Policy · InkConvert",
  description: "What personal data InkConvert processes, why, and the rights you have.",
};

const doc = LEGAL_DOCS.privacy;
const mail = <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>;

function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="legal-table-wrap -mx-1 overflow-x-auto px-1">
      <table className="legal-table min-w-[34rem]">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const sections: LegalSection[] = [
  {
    id: "controller",
    title: "Who is responsible",
    body: (
      <>
        <p>
          The controller responsible for your personal data under the EU General Data Protection Regulation (GDPR) is{" "}
          <strong>{OPERATOR.name}</strong>
          {OPERATOR.address ? <>, {OPERATOR.address}</> : <>, an individual based in {OPERATOR.country}</>}. For
          anything about your data, write to {mail}.
        </p>
        <p>
          This policy explains what we collect when you use InkConvert, why, how long we keep it and what rights you
          have. It applies together with our <Link href="/terms">Terms of Service</Link>.
        </p>
      </>
    ),
  },
  {
    id: "data",
    title: "What data we process",
    body: (
      <>
        <Table
          head={["Category", "What it includes", "Where it comes from"]}
          rows={[
            [
              "Account",
              "Email address, a securely hashed password, account creation and sign-in times.",
              "You, when you sign up and log in.",
            ],
            [
              "Handwriting",
              "The GoodNotes files you upload from your character sheet, the pen strokes of each letter we extract from them, and measurements such as letter spacing, slant and size.",
              "You, when you upload a sheet.",
            ],
            [
              "Your pages",
              "The text you type, the settings you choose (paper, pen, ink, spacing, languages) and the GoodNotes and PDF files we generate for you.",
              "You, when you write and download pages.",
            ],
            [
              "Consent records",
              "Which version of the Terms and Privacy Policy you accepted, and when.",
              "You, when you sign up or accept an update.",
            ],
            [
              "Technical data",
              "IP address, browser and device type, time of requests and error information in server and sign-in logs.",
              "Your browser, automatically.",
            ],
          ]}
        />
        <p>
          Your typed text can contain information about other people, such as names in a letter. Please only type
          what you are entitled to use. We do not read your text or pages except where needed to fix a problem you
          report to us or where the law requires it.
        </p>
      </>
    ),
  },
  {
    id: "handwriting",
    title: "How we treat your handwriting",
    body: (
      <ul>
        <li>We use your handwriting only to write the pages you ask for, in your account.</li>
        <li>
          We do not use it to identify or verify you or anyone else, and we do not analyse it to draw conclusions
          about you, such as your personality or health.
        </li>
        <li>We do not use it to train models for other people, and we never sell or share it.</li>
        <li>
          You can delete individual letters on the Handwriting page, or everything at once by deleting your
          account.
        </li>
      </ul>
    ),
  },
  {
    id: "purposes",
    title: "Why we use it and our legal basis",
    body: (
      <Table
        head={["Purpose", "Legal basis (GDPR)"]}
        rows={[
          [
            "Creating your account, learning your handwriting and generating your pages",
            "Performance of our contract with you, Art. 6(1)(b)",
          ],
          [
            "Emails you need, such as confirming your address or resetting your password. We send no marketing emails.",
            "Performance of contract, Art. 6(1)(b)",
          ],
          [
            "Keeping the Service secure, preventing abuse and fixing errors using logs",
            "Our legitimate interest in a safe, working service, Art. 6(1)(f)",
          ],
          [
            "Recording which Terms and Privacy Policy you accepted",
            "Our legitimate interest in being able to prove the agreement, Art. 6(1)(f)",
          ],
          [
            "Answering your requests and meeting legal obligations, for example from authorities",
            "Legal obligation, Art. 6(1)(c), and performance of contract, Art. 6(1)(b)",
          ],
        ]}
      />
    ),
  },
  {
    id: "recipients",
    title: "Who receives your data",
    body: (
      <>
        <p>
          We do not sell your data and we do not show advertising. We use the following service providers, who
          process data only on our instructions under data processing agreements:
        </p>
        <Table
          head={["Provider", "What for", "Location"]}
          rows={PROCESSORS.map((p) => [
            <a key={p.name} href={p.url} rel="noopener noreferrer" target="_blank">
              {p.name}
            </a>,
            p.role,
            p.location,
          ])}
        />
        <p>
          We may disclose data to authorities or courts when the law requires it. When you open a downloaded file in
          GoodNotes or another app, that app handles it under its own privacy policy. We do not send anything to
          GoodNotes ourselves.
        </p>
      </>
    ),
  },
  {
    id: "transfers",
    title: "Where your data is stored",
    body: (
      <p>
        Your account, handwriting and pages are stored in the European Union. Some of our providers are part of
        groups based outside the European Economic Area, such as in the United States, and may access data, for
        example for support. Where that happens, the transfer is protected by an adequacy decision of the European
        Commission, such as the EU-U.S. Data Privacy Framework, or by the Commission&apos;s Standard Contractual
        Clauses. You can ask us for a copy of these safeguards.
      </p>
    ),
  },
  {
    id: "retention",
    title: "How long we keep it",
    body: (
      <>
        <ul>
          <li>
            <strong>Account, handwriting, pages and consent records:</strong> as long as your account exists. You
            can delete letters and pages yourself at any time.
          </li>
          <li>
            <strong>When you delete your account:</strong> everything above is deleted immediately. Copies in our
            providers&apos; encrypted backups are overwritten automatically, normally within 30 days.
          </li>
          <li>
            <strong>Logs:</strong> kept for a short period for security and troubleshooting, normally no longer than
            90 days.
          </li>
          <li>
            <strong>Emails you send us:</strong> as long as needed to handle your request, and longer only where the
            law requires.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies and storage on your device",
    body: (
      <>
        <p>
          InkConvert uses only what is strictly necessary to work. There are no analytics, advertising or tracking
          cookies, which is why we do not show a cookie banner.
        </p>
        <Table
          head={["Name", "Type", "Purpose", "Duration"]}
          rows={[
            [
              <code key="c">sb-…-auth-token</code>,
              "Cookie",
              "Keeps you signed in securely.",
              "Until you sign out or the session expires",
            ],
            [
              <code key="d">inkconvert.draft</code>,
              "Local storage",
              "Keeps the text you are writing on this device so it is not lost if the page reloads.",
              "Until you sign out or delete your account",
            ],
            [
              <code key="m">inkconvert.editorMode</code>,
              "Local storage",
              "Remembers whether you prefer the text or page view while writing.",
              "Until you clear your browser data",
            ],
            [
              <code key="s">inkconvert.lookSeed</code>,
              "Session storage",
              "Keeps the same handwriting variation while you edit, so the preview does not jump.",
              "Until you close the tab",
            ],
          ]}
        />
      </>
    ),
  },
  {
    id: "rights",
    title: "Your rights",
    body: (
      <>
        <p>Under the GDPR you have the right to:</p>
        <ul>
          <li>
            <strong>access</strong> your data and receive a copy. You can download it yourself in{" "}
            <Link href="/account">Account</Link> under &quot;Download my data&quot;;
          </li>
          <li>
            <strong>rectification</strong> of incorrect data;
          </li>
          <li>
            <strong>erasure</strong>. Delete your account in <Link href="/account">Account</Link> at any time;
          </li>
          <li>
            <strong>restriction</strong> of processing in certain cases;
          </li>
          <li>
            <strong>data portability</strong>. The download is a machine-readable JSON file;
          </li>
          <li>
            <strong>object</strong> to processing based on our legitimate interests, for reasons arising from your
            particular situation.
          </li>
        </ul>
        <p>
          To use any of these rights, write to {mail}. We reply within one month. We may ask you to confirm the
          request from the email address of your account so we know it is really you.
        </p>
        <p>
          You can also lodge a complaint with a data protection authority, in particular in the EU country where
          you live or work. Our lead authority is {SUPERVISORY_AUTHORITY.name}, {SUPERVISORY_AUTHORITY.address} (
          <a href={SUPERVISORY_AUTHORITY.url} rel="noopener noreferrer" target="_blank">
            {SUPERVISORY_AUTHORITY.url.replace(/^https?:\/\//, "")}
          </a>
          ).
        </p>
      </>
    ),
  },
  {
    id: "security",
    title: "Security",
    body: (
      <p>
        Connections to InkConvert are encrypted. Passwords are stored only as secure hashes. Every account can reach
        only its own data, enforced by access rules in the database itself, and access to the systems is limited to
        what is needed to run the Service. No system is perfectly secure, so if we ever learn of a breach that
        puts your data at risk, we will inform you and the authority as the law requires.
      </p>
    ),
  },
  {
    id: "other",
    title: "Children and automated decisions",
    body: (
      <p>
        InkConvert is not meant for anyone under {MIN_AGE}. If we learn that a younger person created an account,
        we will delete it. We do not make decisions about you based solely on automated processing that have legal
        or similarly significant effects.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to this policy",
    body: (
      <p>
        If we change how we process your data in a significant way, we will tell you in the app before the change
        takes effect. The version and date at the top of this page show which policy applies.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalDocument
      href={doc.href}
      title={doc.title}
      meta={`Effective ${doc.effective} · Version ${doc.version}`}
      summary={[
        "We collect what is needed to learn your handwriting and make your pages: your email, your handwriting samples, the text you type and the files we generate.",
        "Your handwriting is used only to write your pages. Never to identify you, never sold, never shared.",
        "Your data is stored in the EU. No ads, no analytics, no tracking cookies.",
        "Download all your data or delete your account at any time in Account.",
      ]}
      sections={sections}
    />
  );
}
