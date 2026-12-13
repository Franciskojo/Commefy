"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { acceptInviteAction } from "./actions";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowRight, ArrowLeft, Lock, Mail, Store, User, ShieldCheck } from "lucide-react";
import { swal } from "@/components/ui/sweet-alert";

export interface AcceptInviteFormProps {
  token: string;
  email: string;
  roleLabel: string;
  tenantName: string;
  hasExistingAccount: boolean;
  expiresAt: string;
}

export function AcceptInviteForm({
  token,
  email,
  roleLabel,
  tenantName,
  hasExistingAccount,
  expiresAt,
}: AcceptInviteFormProps) {
  const [state, formAction, isPending] = useActionState(acceptInviteAction, {});

  useEffect(() => {
    if (state?.error) {
      swal.error("Could Not Accept Invitation", state.error);
    }
  }, [state]);

  const expiryDisplay = expiresAt.slice(0, 10);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 flex flex-col justify-center items-center px-4 sm:px-6 lg:px-8 py-12 relative overflow-hidden">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[600px] h-[350px] bg-indigo-600/10 blur-[140px] rounded-full pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2.5 group">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/commefy-icon.svg"
              alt="Commefy"
              className="w-10 h-10 rounded-xl shadow-lg shadow-indigo-600/30 group-hover:scale-105 transition-transform"
            />
            <span className="text-2xl font-black text-white tracking-tight">Commefy</span>
          </Link>
          <h2 className="mt-4 text-xl font-bold text-white tracking-tight">
            Accept Store Team Invitation
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Join <strong className="text-slate-200">{tenantName}</strong> as {roleLabel}
          </p>
        </div>

        <Card className="bg-slate-900/80 border-slate-800/80 backdrop-blur-xl shadow-2xl">
          <CardHeader className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-white min-w-0">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/20 text-indigo-300 flex items-center justify-center shrink-0">
                  <Store className="w-4 h-4" />
                </div>
                <CardTitle className="text-lg text-white truncate">{tenantName}</CardTitle>
              </div>
              <Badge variant="default" className="shrink-0">
                {roleLabel}
              </Badge>
            </div>
            <CardDescription className="text-slate-400">
              {hasExistingAccount
                ? "Sign in with your existing Commefy password to link this store to your account."
                : "Set up your name and password below to activate your staff dashboard access."}
            </CardDescription>
          </CardHeader>

          <CardContent>
            {hasExistingAccount && (
              <div className="mb-4 p-3.5 bg-indigo-500/10 border border-indigo-500/30 rounded-xl text-indigo-200 text-xs flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                <span>
                  An account already exists for <strong>{email}</strong>. Enter your existing
                  Commefy password to accept this invitation.
                </span>
              </div>
            )}

            {state?.error && (
              <div className="mb-4 p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs font-medium flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                {state.error}
              </div>
            )}

            <form action={formAction} className="space-y-4">
              <input type="hidden" name="token" value={token} />
              <input
                type="hidden"
                name="hasExistingAccount"
                value={hasExistingAccount ? "true" : "false"}
              />

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Invited Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    readOnly
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-950/40 border border-slate-800 rounded-xl text-sm text-slate-300 cursor-not-allowed"
                  />
                </div>
              </div>

              {!hasExistingAccount && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">Full Name *</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      name="name"
                      type="text"
                      required
                      minLength={2}
                      placeholder="Alex Mensah"
                      autoComplete="name"
                      className="w-full pl-10 pr-3.5 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  {hasExistingAccount ? "Current Password *" : "Create Password * (min 8 chars)"}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={hasExistingAccount ? 1 : 8}
                    placeholder="••••••••••••"
                    autoComplete={hasExistingAccount ? "current-password" : "new-password"}
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                  />
                </div>
                {hasExistingAccount && (
                  <div className="text-right">
                    <Link
                      href="/auth/forgot-password"
                      className="text-[11px] text-indigo-400 hover:text-indigo-300 font-medium"
                    >
                      Forgot your password?
                    </Link>
                  </div>
                )}
              </div>

              {!hasExistingAccount && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Confirm Password *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      name="confirmPassword"
                      type="password"
                      required
                      minLength={8}
                      placeholder="••••••••••••"
                      autoComplete="new-password"
                      className="w-full pl-10 pr-3.5 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                    />
                  </div>
                </div>
              )}

              <Button
                type="submit"
                disabled={isPending}
                className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-2.5 rounded-xl transition-all shadow-lg shadow-indigo-600/25 mt-2"
              >
                {isPending
                  ? "Activating access..."
                  : hasExistingAccount
                    ? "Confirm Password & Join Store"
                    : "Create Account & Join Store"}
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </form>
          </CardContent>

          <CardFooter className="flex flex-col gap-2 border-t border-slate-800/80 pt-4 text-center">
            <p className="text-[11px] text-slate-500">Invitation valid until {expiryDisplay} (UTC)</p>
            <Link
              href="/auth/login"
              className="inline-flex items-center justify-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Return to Sign In
            </Link>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
