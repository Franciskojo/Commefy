import Link from "next/link";
import { getStaffInviteDetails } from "@/features/staff/service";
import { AcceptInviteForm } from "./AcceptInviteForm";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { AlertTriangle, ArrowLeft } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AcceptInvitePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const rawToken = token || "";
  const details = await getStaffInviteDetails(rawToken);

  if (!details.valid) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 flex flex-col justify-center items-center px-4 py-12">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <Link href="/" className="inline-flex items-center gap-2.5 group">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/commefy-icon.svg"
                alt="Commefy"
                className="w-10 h-10 rounded-xl shadow-lg shadow-indigo-600/30"
              />
              <span className="text-2xl font-black text-white tracking-tight">Commefy</span>
            </Link>
          </div>

          <Card className="bg-slate-900/80 border-slate-800/80 backdrop-blur-xl shadow-2xl text-center">
            <CardHeader>
              <div className="w-12 h-12 rounded-full bg-amber-500/15 text-amber-400 flex items-center justify-center mx-auto mb-3">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <CardTitle className="text-lg text-white">Invitation Unavailable</CardTitle>
              <CardDescription className="text-slate-400">{details.reason}</CardDescription>
            </CardHeader>
            <CardContent className="pt-2 pb-6">
              <Link
                href="/auth/login"
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors"
              >
                <ArrowLeft className="w-4 h-4" /> Go to Sign In
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <AcceptInviteForm
      token={rawToken}
      email={details.email}
      roleLabel={details.roleLabel}
      tenantName={details.tenantName}
      hasExistingAccount={details.hasExistingAccount}
      expiresAt={details.expiresAt}
    />
  );
}
