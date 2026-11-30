import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument, type LegalSection } from "@/components/legal/LegalDocument";
import { LEGAL_DOCS, MIN_AGE, OPERATOR } from "@/lib/legal/config";

export const metadata: Metadata = {
  title: "Terms of Service · InkConvert",
  description: "The terms that apply when you use InkConvert.",
};

const doc = LEGAL_DOCS.terms;
const mail = <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>;

const sections: LegalSection[] = [
  {
    id: "about",
    title: "About these terms",
    body: (
      <>
        <p>
          These Terms of Service (&quot;Terms&quot;) govern your use of InkConvert, the website and app that turns
          typed text into handwriting based on samples of your own handwriting (the &quot;Service&quot;). The Service
          is provided by <strong>{OPERATOR.name}</strong>
          {OPERATOR.address ? <>, {OPERATOR.address}</> : null} (&quot;we&quot;, &quot;us&quot;), an individual
          based in {OPERATOR.country}. Full contact details are in the <Link href="/imprint">Legal notice</Link>.
        </p>
        <p>
          By creating an account you agree to these Terms. How we handle personal data is explained in our{" "}
          <Link href="/privacy">Privacy Policy</Link>. If you do not agree, please do not create an account.
        </p>
      </>
    ),
  },
  {
    id: "service",
    title: "What InkConvert does",
    body: (
      <>
        <p>
          You fill in a character sheet once, upload it, and InkConvert learns how you write each letter. You can
          then type text and download pages in your handwriting as a GoodNotes file or a PDF.
        </p>
        <ul>
          <li>
            The result is generated from your samples. It imitates your handwriting closely but is not identical to
            writing by hand, and its quality depends on the samples you provide.
          </li>
          <li>
            InkConvert is an independent product. It is not affiliated with, endorsed by or sponsored by GoodNotes.
            GoodNotes is a trademark of its owner, and you need your own copy of GoodNotes to open GoodNotes files.
          </li>
          <li>
            We may improve, change or remove features over time. If a change significantly reduces what you can do,
            we will tell you in advance where reasonably possible.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "account",
    title: "Your account",
    body: (
      <ul>
        <li>You must be at least {MIN_AGE} years old to create an account.</li>
        <li>Use a valid email address that you control. An account is for one person and may not be shared.</li>
        <li>
          Keep your password confidential. You are responsible for activity in your account unless it happened
          without your fault. Tell us at {mail} if you think someone else has access.
        </li>
      </ul>
    ),
  },
  {
    id: "content",
    title: "Your handwriting and your content",
    body: (
      <>
        <p>
          Your handwriting samples, the text you type and the pages you generate remain yours. We claim no
          ownership over them.
        </p>
        <p>
          You give us a limited, non-exclusive permission to store, process and display that content only as far as
          needed to run the Service for you, for example to create the pages you ask for. This permission ends when
          you delete the content or your account, apart from short-lived backups described in the Privacy Policy.
        </p>
        <p>
          You confirm that the handwriting you upload is your own, or that you have the clear permission of the
          person whose handwriting it is, and that the text you type does not infringe anyone else&apos;s rights.
        </p>
      </>
    ),
  },
  {
    id: "acceptable-use",
    title: "Acceptable use",
    body: (
      <>
        <p>Handwriting can carry trust. You must not use InkConvert to:</p>
        <ul>
          <li>imitate another person&apos;s handwriting without their permission, or pretend to be someone else;</li>
          <li>
            create or imitate signatures, or produce documents meant to deceive, such as forged letters, contracts,
            prescriptions, certificates or official forms;
          </li>
          <li>
            submit generated pages as handwritten where handwriting is required, for example in exams or
            assignments, unless the rules that apply to you allow it. You are responsible for following the rules
            of your school, employer or any authority;
          </li>
          <li>create content that is illegal, harassing, hateful or that infringes the rights of others;</li>
          <li>
            interfere with the Service: overload it, bypass security or limits, access other users&apos; data, or
            copy or extract the Service by automated means, except as allowed by law.
          </li>
        </ul>
        <p>
          If you break these rules we may remove the content concerned and, for serious or repeated breaches,
          suspend or close the account. Unless the situation is urgent or the law prevents it, we will tell you first
          and give you a chance to respond.
        </p>
      </>
    ),
  },
  {
    id: "ours",
    title: "Our rights in the Service",
    body: (
      <p>
        The InkConvert software, design, character sheets and brand belong to us or our licensors. You may use them
        only to use the Service as intended. Pages you generate are yours to use, share or print, subject to these
        Terms.
      </p>
    ),
  },
  {
    id: "fees",
    title: "Price",
    body: (
      <p>
        InkConvert is currently free of charge. If we introduce paid features, we will describe them and their
        price clearly before you can buy them, and nothing will be charged without your separate, explicit
        agreement.
      </p>
    ),
  },
  {
    id: "availability",
    title: "Availability",
    body: (
      <p>
        We work to keep InkConvert running reliably, but we cannot promise that it will always be available or free
        of errors. Maintenance, updates or circumstances outside our control can cause interruptions. Please keep
        your own copies of pages that matter to you.
      </p>
    ),
  },
  {
    id: "ending",
    title: "Ending your account",
    body: (
      <>
        <p>
          You can stop using InkConvert at any time and delete your account in{" "}
          <Link href="/account">Account</Link>. Deleting it permanently removes your login, handwriting samples,
          uploads, preferences and generated pages, as described in the Privacy Policy.
        </p>
        <p>
          We may close accounts for serious breaches of these Terms as described above, or end the Service as a
          whole. If we end the Service, we will give you at least 30 days&apos; notice so you can download your
          pages and your data.
        </p>
      </>
    ),
  },
  {
    id: "liability",
    title: "Warranty and liability",
    body: (
      <>
        <p>
          Nothing in these Terms limits rights you have as a consumer under mandatory law, including your statutory
          rights if the Service does not conform to what was agreed.
        </p>
        <p>
          We are fully liable for damage caused intentionally or through gross negligence, for injury to life, body
          or health, and wherever the law does not allow liability to be limited. For other damage caused by slight
          negligence, we are liable only if we breach an obligation that is essential to the Service, and only up to
          the damage that was typical and foreseeable when you started using it.
        </p>
        <p>
          We are not responsible for how you use generated pages or for decisions others make based on them, for
          example whether a school or organisation accepts them.
        </p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes to these Terms",
    body: (
      <p>
        We may update these Terms, for example when we add features or the law changes. For significant changes we
        will tell you in the app before they take effect and ask you to accept the new version. If you do not
        accept, you can delete your account and download your data first. The version and date at the top of this
        page show which Terms apply.
      </p>
    ),
  },
  {
    id: "law",
    title: "Governing law and disputes",
    body: (
      <>
        <p>
          These Terms are governed by the law of {OPERATOR.country}. If you are a consumer living in another country,
          you keep the protection of the mandatory consumer laws of the country where you live.
        </p>
        <p>
          Please contact us first at {mail} so we can try to solve any problem together. Disputes go to{" "}
          {OPERATOR.courts}, but as a consumer you may also bring a claim before the courts where you live.
        </p>
      </>
    ),
  },
  {
    id: "contact",
    title: "Contact",
    body: (
      <p>
        Questions about these Terms: {mail}
        {OPERATOR.address ? (
          <>
            , or by post to {OPERATOR.name}, {OPERATOR.address}
          </>
        ) : null}
        .
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalDocument
      href={doc.href}
      title={doc.title}
      meta={`Effective ${doc.effective} · Version ${doc.version}`}
      summary={[
        `You need to be at least ${MIN_AGE} and keep your login to yourself.`,
        "Your handwriting, text and pages stay yours. We only use them to make your pages.",
        "Only use your own handwriting, or someone else's with their permission. No signatures, forgeries or deception.",
        "InkConvert is free today. Nothing will ever be charged without your explicit agreement.",
        "You can delete your account and all your data at any time.",
      ]}
      sections={sections}
    />
  );
}
