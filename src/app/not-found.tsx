import { StatusPage } from "@/components/StatusPage";

export default function NotFound() {
  return (
    <StatusPage
      code="404"
      title="This page doesn’t exist"
      lead="The link may be outdated, or the page was moved. Head back to InkConvert and continue from there."
      primaryHref="/"
      primaryLabel="Back to InkConvert"
      secondaryHref="/login"
      secondaryLabel="Log in"
    />
  );
}
