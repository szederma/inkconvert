import { StatusPage } from "@/components/StatusPage";

export default function AppNotFound() {
  return (
    <StatusPage
      code="404"
      title="Page not found"
      lead="That screen isn’t part of InkConvert. Go back to writing or check your account."
      primaryHref="/create"
      primaryLabel="Go to Write"
      secondaryHref="/account"
      secondaryLabel="Account"
    />
  );
}
