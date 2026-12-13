"use client";

import React, { useState, useTransition } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { swal } from "@/components/ui/sweet-alert";
import type { MfaStatusSummary } from "@/features/auth/mfa";
import {
  cancelMfaEnrollmentAction,
  confirmMfaEnrollmentAction,
  disableMfaAction,
  regenerateRecoveryCodesAction,
  startMfaEnrollmentAction,
} from "@/features/auth/mfa-actions";
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
} from "lucide-react";

interface MfaSecurityPanelProps {
  initialStatus: MfaStatusSummary;
  revalidatePathValue: string;
}

function groupBase32(secret: string): string {
  return secret.match(/.{1,4}/g)?.join(" ") || secret;
}

export function MfaSecurityPanel({
  initialStatus,
  revalidatePathValue,
}: MfaSecurityPanelProps) {
  const [status, setStatus] = useState<MfaStatusSummary>(initialStatus);
  const [setupData, setSetupData] = useState<{
    secret: string;
    qrDataUrl: string;
    otpauthUri: string;
  } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const [enrollCode, setEnrollCode] = useState("");
  const [regenPassword, setRegenPassword] = useState("");
  const [regenCode, setRegenCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [disableCode, setDisableCode] = useState("");

  const [isPending, startTransition] = useTransition();

  const handleStartSetup = () => {
    startTransition(async () => {
      const res = await startMfaEnrollmentAction(revalidatePathValue);
      if (res.error) {
        swal.error("Could Not Start Setup", res.error);
        return;
      }
      if (res.secret && res.qrDataUrl && res.otpauthUri) {
        setSetupData({
          secret: res.secret,
          qrDataUrl: res.qrDataUrl,
          otpauthUri: res.otpauthUri,
        });
        setRecoveryCodes(null);
        setEnrollCode("");
      }
    });
  };

  const handleCancelSetup = () => {
    startTransition(async () => {
      await cancelMfaEnrollmentAction(revalidatePathValue);
      setSetupData(null);
      setEnrollCode("");
    });
  };

  const handleConfirmEnrollment = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData();
    formData.set("code", enrollCode);
    formData.set("revalidatePath", revalidatePathValue);

    startTransition(async () => {
      const res = await confirmMfaEnrollmentAction(formData);
      if (res.error) {
        swal.error("Verification Failed", res.error);
        return;
      }
      if (res.status) setStatus(res.status);
      if (res.recoveryCodes) setRecoveryCodes(res.recoveryCodes);
      setSetupData(null);
      setEnrollCode("");
      swal.success(
        "Two-Factor Authentication Enabled!",
        "Save your 10 single-use recovery codes in a safe place right now.",
      );
    });
  };

  const handleRegenerateCodes = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData();
    formData.set("password", regenPassword);
    formData.set("code", regenCode);
    formData.set("revalidatePath", revalidatePathValue);

    startTransition(async () => {
      const res = await regenerateRecoveryCodesAction(formData);
      if (res.error) {
        swal.error("Could Not Regenerate Codes", res.error);
        return;
      }
      if (res.status) setStatus(res.status);
      if (res.recoveryCodes) setRecoveryCodes(res.recoveryCodes);
      setRegenPassword("");
      setRegenCode("");
      swal.success(
        "Recovery Codes Regenerated",
        "Your previous recovery codes are now invalid. Save the new codes shown below.",
      );
    });
  };

  const handleDisableMfa = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const confirmed = await swal.confirm({
      title: "Disable Two-Factor Authentication?",
      text: "Your account will only be protected by your password if you turn off MFA.",
      confirmText: "Yes, Disable MFA",
      danger: true,
    });
    if (!confirmed) return;

    const formData = new FormData();
    formData.set("password", disablePassword);
    formData.set("code", disableCode);
    formData.set("revalidatePath", revalidatePathValue);

    startTransition(async () => {
      const res = await disableMfaAction(formData);
      if (res.error) {
        swal.error("Could Not Disable MFA", res.error);
        return;
      }
      if (res.status) setStatus(res.status);
      setRecoveryCodes(null);
      setDisablePassword("");
      setDisableCode("");
      swal.success("MFA Disabled", "Two-factor authentication has been turned off.");
    });
  };

  const handleCopySecret = async () => {
    if (!setupData?.secret) return;
    await navigator.clipboard.writeText(setupData.secret);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2000);
  };

  const handleCopyRecoveryCodes = async () => {
    if (!recoveryCodes) return;
    await navigator.clipboard.writeText(recoveryCodes.join("\n"));
    setCopiedCodes(true);
    setTimeout(() => setCopiedCodes(false), 2000);
  };

  const handleDownloadRecoveryCodes = () => {
    if (!recoveryCodes) return;
    const content = [
      "Commefy Account Recovery Codes",
      `Account: ${status.email}`,
      `Generated: ${new Date().toISOString()}`,
      "",
      "Each code can be used ONCE if you lose access to your authenticator app:",
      "",
      ...recoveryCodes.map((c, idx) => `${String(idx + 1).padStart(2, " ")}. ${c}`),
      "",
    ].join("\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "commefy-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Account Security &amp; MFA
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Protect <strong>{status.email}</strong> with Time-based One-Time Password (TOTP)
          two-factor authentication.
        </p>
      </div>

      {/* Status Overview Card */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                status.enabled
                  ? "bg-emerald-50 text-emerald-600"
                  : "bg-amber-50 text-amber-600"
              }`}
            >
              {status.enabled ? (
                <ShieldCheck className="w-6 h-6" />
              ) : (
                <ShieldAlert className="w-6 h-6" />
              )}
            </div>
            <div>
              <CardTitle className="text-lg">Two-Factor Authentication (Authenticator App)</CardTitle>
              <CardDescription className="mt-0.5">
                {status.enabled
                  ? `Active since ${status.enabledAt ? status.enabledAt.slice(0, 10) : "recently"} · ${status.recoveryCodesRemaining} backup recovery code${status.recoveryCodesRemaining === 1 ? "" : "s"} remaining`
                  : "Add an authenticator app like Google Authenticator, Authy, 1Password, or Microsoft Authenticator."}
              </CardDescription>
            </div>
          </div>

          <Badge variant={status.enabled ? "success" : "warning"} className="self-start sm:self-center">
            {status.enabled ? "MFA Enabled" : "Not Enabled"}
          </Badge>
        </CardHeader>

        {!status.enabled && !setupData && (
          <CardContent className="pt-0">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="text-xs text-slate-600 space-y-1">
                <p className="font-semibold text-slate-800">Why enable Two-Factor Authentication?</p>
                <p>
                  Even if your password is compromised, attackers cannot sign in without your
                  6-digit time-based verification code.
                </p>
              </div>
              <Button onClick={handleStartSetup} disabled={isPending} className="shrink-0">
                <Smartphone className="w-4 h-4 mr-1.5" />
                {isPending ? "Generating Key..." : "Enable Two-Factor Authentication"}
              </Button>
            </div>
          </CardContent>
        )}
      </Card>

      {/* Recovery Codes Vault (Displayed after Enabling or Regenerating) */}
      {recoveryCodes && (
        <Card className="border-emerald-300 bg-emerald-50/40">
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-emerald-950 flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-emerald-600" /> Save Your Recovery Codes
                </CardTitle>
                <CardDescription className="text-emerald-800 mt-1">
                  These 10 single-use backup codes are shown <strong>only once</strong>. Store them
                  in a password manager or print them out in case you lose your phone.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button variant="secondary" size="sm" onClick={handleCopyRecoveryCodes}>
                  {copiedCodes ? (
                    <>
                      <Check className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 mr-1" /> Copy All
                    </>
                  )}
                </Button>
                <Button variant="secondary" size="sm" onClick={handleDownloadRecoveryCodes}>
                  <Download className="w-3.5 h-3.5 mr-1" /> Download .txt
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {recoveryCodes.map((code) => (
                <div
                  key={code}
                  className="px-3 py-2 rounded-lg bg-white border border-emerald-200 font-mono text-xs font-bold text-slate-900 text-center tracking-wider shadow-2xs"
                >
                  {code}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Active Enrollment Wizard */}
      {!status.enabled && setupData && (
        <Card className="border-indigo-200">
          <CardHeader>
            <CardTitle>Set Up Authenticator App</CardTitle>
            <CardDescription>
              Scan the QR code below with your authenticator app, then enter the 6-digit code to
              activate MFA.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
              {/* Step 1: QR & Manual Key */}
              <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col items-center text-center space-y-4">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                  Step 1 · Scan QR Code
                </span>
                <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={setupData.qrDataUrl}
                    alt="Commefy Two-Factor Authentication QR Code"
                    width={220}
                    height={220}
                    className="w-48 h-48"
                  />
                </div>

                <div className="w-full space-y-1.5">
                  <p className="text-[11px] font-medium text-slate-500">
                    Can&apos;t scan? Enter this setup key manually:
                  </p>
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200">
                    <code className="text-xs font-mono font-bold text-slate-800 break-all">
                      {groupBase32(setupData.secret)}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopySecret}
                      className="p-1.5 text-slate-500 hover:text-indigo-600 rounded-md hover:bg-slate-100 shrink-0 cursor-pointer"
                      title="Copy secret key"
                    >
                      {copiedSecret ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Step 2: Verify 6-Digit Code */}
              <form onSubmit={handleConfirmEnrollment} className="space-y-4">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 block">
                  Step 2 · Verify Code
                </span>
                <p className="text-xs text-slate-600">
                  Enter the 6-digit code displayed by your authenticator app to confirm your setup
                  and generate your 10 emergency recovery codes.
                </p>

                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-slate-700">
                    6-Digit Verification Code *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    value={enrollCode}
                    onChange={(e) => setEnrollCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-center font-mono text-lg tracking-[0.35em] text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <Button type="submit" disabled={isPending || enrollCode.length !== 6}>
                    <ShieldCheck className="w-4 h-4 mr-1.5" />
                    {isPending ? "Verifying..." : "Verify & Activate MFA"}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleCancelSetup}
                    disabled={isPending}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Enabled Management Cards */}
      {status.enabled && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Regenerate Backup Recovery Codes */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-indigo-600" /> Regenerate Recovery Codes
              </CardTitle>
              <CardDescription>
                Generate 10 new single-use backup codes. All existing unused recovery codes will be
                invalidated.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleRegenerateCodes} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Current Password *
                  </label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={regenPassword}
                      onChange={(e) => setRegenPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    6-Digit Authenticator Code *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={regenCode}
                    onChange={(e) => setRegenCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tracking-widest text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <Button type="submit" variant="secondary" disabled={isPending} className="w-full">
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                  Generate New Recovery Codes
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Disable MFA */}
          <Card className="border-rose-200">
            <CardHeader>
              <CardTitle className="text-base text-rose-900 flex items-center gap-2">
                <ShieldOff className="w-4 h-4 text-rose-600" /> Disable Two-Factor Authentication
              </CardTitle>
              <CardDescription>
                Turn off TOTP protection for this account. Requires your password and current
                verification code (or a recovery key).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleDisableMfa} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Current Password *
                  </label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={disablePassword}
                      onChange={(e) => setDisablePassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    6-Digit Code or Recovery Key *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    value={disableCode}
                    onChange={(e) => setDisableCode(e.target.value.trim())}
                    placeholder="123456 or xxxx-xxxx"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tracking-widest text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                <Button
                  type="submit"
                  variant="danger"
                  disabled={isPending}
                  className="w-full"
                >
                  <ShieldOff className="w-3.5 h-3.5 mr-1.5" />
                  Disable MFA
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
