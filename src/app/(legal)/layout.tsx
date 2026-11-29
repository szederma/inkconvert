import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/legal/LegalLinks";
import { getHeaderState } from "@/lib/headerState";

export default async function LegalLayout({ children }: { children: React.ReactNode }) {
  const { signedIn, ready } = await getHeaderState();

  return (
    <div className="flex min-h-full flex-col">
      <div className="print:hidden">
        <SiteHeader signedIn={signedIn} ready={ready} />
      </div>
      <main className="flex-1">{children}</main>
      <SiteFooter className="print:hidden" />
    </div>
  );
}
