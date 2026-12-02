import { requireAdminPage } from "@/lib/auth/requireAdmin";
import { AdminInvitesClient } from "@/components/admin/AdminInvitesClient";

export const metadata = { title: "Invite codes · InkConvert" };

export default async function AdminInvitesPage() {
  await requireAdminPage("/admin/invites");
  return <AdminInvitesClient />;
}
