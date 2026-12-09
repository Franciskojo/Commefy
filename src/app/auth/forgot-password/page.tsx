"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { forgotPasswordAction } from "./actions";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Mail, ArrowRight, ArrowLeft, CheckCircle2 } from "lucide-react";
import { swal } from "@/components/ui/sweet-alert";

export default function ForgotPasswordPage() {
  const [state, formAction, isPending] = useActionState(forgotPasswordAction, {});

  useEffect(() => {
    if (state?.success) {
      swal.success("Reset Link Sent!", state.message, 4000);
    } else if (state?.error) {
      swal.error("Request Failed", state.error);
    }
  }, [state]);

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
          <h2 className="mt-4 text-xl font-bold text-white tracking-tight">Reset your password</h2>
          <p className="mt-1 text-xs text-slate-400">
            We&apos;ll email you a secure link to choose a new password
          </p>
        </div>

        <Card className="bg-slate-900/80 border-slate-800/80 backdrop-blur-xl shadow-2xl">
          <CardHeader className="space-y-1">
            <CardTitle className="text-lg text-white">Forgot Password</CardTitle>
            <CardDescription className="text-slate-400">
              Enter the work email registered with your store or staff account
            </CardDescription>
          </CardHeader>
          <CardContent>
            {state?.success && (
              <div className="mb-4 p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-300 text-xs font-medium flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{state.message}</span>
              </div>
            )}

            {state?.error && (
              <div className="mb-4 p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs font-medium flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                {state.error}
              </div>
            )}

            <form action={formAction} className="space-y-4">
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
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={isPending}
                className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-2.5 rounded-xl transition-all shadow-lg shadow-indigo-600/25 mt-2"
              >
                {isPending ? "Sending reset link..." : "Send Password Reset Link"}
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </form>
          </CardContent>
          <CardFooter className="flex flex-col gap-3 border-t border-slate-800/80 pt-4 text-center">
            <Link
              href="/auth/login"
              className="inline-flex items-center justify-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
            </Link>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
