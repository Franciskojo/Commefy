import { requirePlatformStaff } from "@/lib/auth/context";
import { getMfaStatus } from "@/features/auth/mfa";
import { MfaSecurityPanel } from "@/components/security/MfaSecurityPanel";

export default async function PlatformSecurityMfaPage() {
  const actor = await requirePlatformStaff();
  const status = await getMfaStatus(actor.user._id);

  return (
    <MfaSecurityPanel
      initialStatus={status}
      revalidatePathValue="/platform/security"
    />
  );
}
