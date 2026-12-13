"use client";

import { useActionState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import Link from "next/link";
import { swal } from "@/components/ui/sweet-alert";
import { loginAction } from "./actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { PasswordInput } from "@/components/ui/password-input";
import { Lock, Mail, ArrowRight } from "lucide-react";

function LoginFormInner() {
  const [state, formAction, isPending] = useActionState(loginAction, {});
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirect") || "";

  useEffect(() => {
    if (state?.error) {
      swal.error("Sign In Failed", state.error);
    }
  }, [state]);

  return (
    <div className="min-h-dvh bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 flex flex-col justify-center items-center px-4 sm:px-6 lg:px-8 py-8 sm:py-12 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] relative overflow-hidden">
      {/* Background glow effects */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[600px] h-[350px] bg-indigo-600/10 blur-[140px] rounded-full pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        <div className="text-center mb-6 sm:mb-8">
          <Link href="/" className="inline-flex items-center gap-2.5 group">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/commefy-icon.svg"
              alt="Commefy"
              className="w-10 h-10 rounded-xl shadow-lg shadow-indigo-600/30 group-hover:scale-105 transition-transform"
            />
            <span className="text-2xl font-black text-white tracking-tight">Commefy</span>
          </Link>
          <h2 className="mt-4 text-lg sm:text-xl font-bold text-white tracking-tight">Sign in to your account</h2>
        </div>

        <Card className="bg-slate-900/80 border-slate-800/80 backdrop-blur-xl shadow-2xl">
          <CardContent className="p-4 sm:p-6 pt-5 sm:pt-6">
            {state?.error && (
              <div className="mb-4 p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs font-medium flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                {state.error}
              </div>
            )}

            <form action={formAction} className="space-y-4">
              {redirectTo && <input type="hidden" name="redirect" value={redirectTo} />}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Work Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    name="email"
                    type="email"
                    required
                    placeholder="merchant@example.com"
                    autoComplete="email"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-300">Password</label>
                  <Link
                    href="/auth/forgot-password"
                    className="text-xs font-semibold text-indigo-400 hover:text-indigo-300 py-0.5"
                  >
                    Forgot password?
                  </Link>
                </div>
                <PasswordInput
                  name="password"
                  required
                  placeholder="••••••••••••"
                  autoComplete="current-password"
                  leftIcon={<Lock className="w-4 h-4 text-slate-500" />}
                  toggleClassName="text-slate-400 hover:text-slate-200"
                  className="w-full min-h-[44px] pl-10 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
                />
              </div>

              <Button
                type="submit"
                disabled={isPending}
                className="w-full min-h-[46px] bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-2.5 rounded-xl transition-all shadow-lg shadow-indigo-600/25 mt-2"
              >
                {isPending ? "Authenticating..." : "Sign In"}
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </form>
          </CardContent>
          <CardFooter className="p-4 sm:p-6 flex flex-col gap-3 border-t border-slate-800/80 pt-4 text-center">
            <p className="text-xs text-slate-400">
              Don&apos;t have a store yet?{" "}
              <Link href="/auth/register" className="text-indigo-400 hover:text-indigo-300 font-semibold underline underline-offset-4">
                Launch your store
              </Link>
            </p>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginFormInner />
    </Suspense>
  );
}
