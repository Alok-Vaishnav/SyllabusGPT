import Link from "next/link";
import { ArrowLeft, GraduationCap, Mail, Sparkles } from "lucide-react";

export default function ForgotPasswordPage() {
  return <main className="flex min-h-screen items-center justify-center bg-[#fafaff] px-4 py-12"><section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-xl sm:p-9">
    <Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-slate-500"><ArrowLeft className="h-4 w-4"/> Back to home</Link>
    <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white"><GraduationCap/></div>
    <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700"><Sparkles className="h-3.5 w-3.5"/> Password-free sign-in</span>
    <h1 className="mt-4 font-display text-3xl font-extrabold text-slate-950">No password to reset</h1>
    <p className="mt-2 text-sm leading-6 text-slate-500">SyllabusGPT signs you in with a six-digit code sent to your email. Request a fresh code from the sign-in page whenever you need one.</p>
    <Link href="/login" className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white hover:bg-indigo-700"><Mail className="h-4 w-4"/> Continue with email</Link>
  </section></main>;
}
