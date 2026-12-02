import Link from "next/link";
import { AuthDoodle } from "./AuthDoodle";

/** Login / signup frame: form on one side, optional notebook doodle on the other. */
export function AuthShell({
  children,
  showAside = true,
}: {
  children: React.ReactNode;
  /** When false, centers the form alone (used for confirm-email). */
  showAside?: boolean;
}) {
  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-5 py-10">
      <Link href="/" className="mb-8 font-display text-xl lg:mb-10">
        InkConvert
      </Link>
      {showAside ? (
        <div className="grid flex-1 items-center gap-8 lg:grid-cols-2 lg:gap-20">
          <div className="w-full">{children}</div>
          <AuthDoodle className="hidden lg:block" />
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-md">{children}</div>
        </div>
      )}
    </div>
  );
}
