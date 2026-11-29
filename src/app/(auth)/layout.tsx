import { SiteFooter } from "@/components/legal/LegalLinks";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <div className="flex-1">{children}</div>
      <SiteFooter />
    </div>
  );
}
