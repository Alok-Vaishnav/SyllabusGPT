"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth, useSignIn, useSignUp } from "@clerk/nextjs";
import { ArrowLeft, ArrowRight, GraduationCap, Mail, Sparkles, UserRound } from "lucide-react";

type Mode = "login" | "register";
type Stage = "email" | "verify";
type AuthError = { longMessage?: string; message?: string; errors?: { longMessage?: string; message?: string }[] };

function messageFor(error: unknown) {
  const problem = error as AuthError | null;
  return problem?.errors?.[0]?.longMessage || problem?.errors?.[0]?.message || problem?.longMessage || problem?.message || "We couldn’t complete that request. Please try again.";
}

function safeRedirect(value?: string) {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/workspace";
}

export default function LoginForm({ initialMode = "login", redirectTo }: { initialMode?: Mode; redirectTo?: string }) {
  const router = useRouter();
  const { isLoaded: authLoaded, isSignedIn } = useAuth();
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [stage, setStage] = useState<Stage>("email");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);
  const destination = safeRedirect(redirectTo);

  useEffect(() => {
    if (authLoaded && isSignedIn) router.replace(destination);
  }, [authLoaded, destination, isSignedIn, router]);

  useEffect(() => {
    if (stage !== "verify" || resendSeconds <= 0) return;
    const timer = window.setTimeout(() => setResendSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSeconds, stage]);

  const finalize = async (flow: "signIn" | "signUp") => {
    const navigate = ({ decorateUrl }: { decorateUrl: (url: string) => string }) => {
      const url = decorateUrl(destination);
      if (/^https?:\/\//i.test(url)) window.location.assign(url);
      else router.replace(url);
    };
    const result = flow === "signIn"
      ? await signIn.finalize({ navigate })
      : await signUp.finalize({ navigate });
    if (result.error) setError(messageFor(result.error));
  };

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (mode === "register" && name.trim().length < 2) {
      setError("Enter your full name to create an account.");
      return;
    }

    setPending(true);
    try {
      if (mode === "login") {
        const created = await signIn.create({ identifier: normalizedEmail });
        if (created.error) throw created.error;
        const sent = await signIn.emailCode.sendCode();
        if (sent.error) throw sent.error;
      } else {
        const parts = name.trim().split(/\s+/);
        const created = await signUp.create({
          emailAddress: normalizedEmail,
          firstName: parts[0],
          ...(parts.length > 1 ? { lastName: parts.slice(1).join(" ") } : {}),
        });
        if (created.error) throw created.error;
        const sent = await signUp.verifications.sendEmailCode();
        if (sent.error) throw sent.error;
      }
      setEmail(normalizedEmail);
      setStage("verify");
      setCode("");
      setResendSeconds(30);
      setNotice(`We sent a six-digit verification code to ${normalizedEmail}.`);
    } catch (requestError) {
      setError(messageFor(requestError));
    } finally {
      setPending(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const cleanCode = code.replace(/\D/g, "");
    if (!/^\d{6}$/.test(cleanCode)) {
      setError("Enter the six-digit code from your email.");
      return;
    }
    setPending(true);
    try {
      if (mode === "login") {
        const result = await signIn.emailCode.verifyCode({ code: cleanCode });
        if (result.error) throw result.error;
        if (signIn.status === "complete") await finalize("signIn");
        else if (signIn.status === "needs_second_factor") setError("This account needs an additional verification step. Contact support to finish signing in.");
        else setError("The sign-in needs another step. Check your email and try again.");
      } else {
        const result = await signUp.verifications.verifyEmailCode({ code: cleanCode });
        if (result.error) throw result.error;
        if (signUp.status === "complete") await finalize("signUp");
        else setError("The verification is complete, but this account needs another setup step. Please try again.");
      }
    } catch (verifyError) {
      setError(messageFor(verifyError));
    } finally {
      setPending(false);
    }
  }

  async function resendCode() {
    if (pending || resendSeconds > 0) return;
    setPending(true);
    setError("");
    try {
      const result = mode === "login"
        ? await signIn.emailCode.sendCode()
        : await signUp.verifications.sendEmailCode();
      if (result.error) throw result.error;
      setResendSeconds(30);
      setNotice(`A new verification code was sent to ${email}.`);
    } catch (resendError) {
      setError(messageFor(resendError));
    } finally {
      setPending(false);
    }
  }

  async function changeEmail() {
    await signIn.reset();
    await signUp.reset();
    setStage("email");
    setCode("");
    setError("");
    setNotice("");
    setResendSeconds(0);
  }

  const loading = !authLoaded;

  return <main className="auth-theme grid min-h-screen bg-[#fafaff] lg:grid-cols-2">
    <aside className="relative hidden overflow-hidden bg-gradient-to-br from-indigo-700 via-violet-700 to-blue-700 p-12 text-white lg:flex lg:flex-col lg:justify-between">
      <div aria-hidden="true" className="absolute -right-20 top-24 h-80 w-80 rounded-full border border-white/15" /><div aria-hidden="true" className="absolute right-12 top-44 h-48 w-48 rounded-full border border-white/20" />
      <Link href="/" className="relative flex items-center gap-2.5"><GraduationCap className="h-9 w-9"/><span className="font-display text-xl font-extrabold">SyllabusGPT</span></Link>
      <div className="relative max-w-lg"><div className="mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-white/15 ring-1 ring-white/20"><Sparkles className="h-10 w-10"/></div><p className="text-xs font-bold uppercase tracking-[.2em] text-indigo-100">Your ideas, organized</p><h1 className="mt-4 font-display text-5xl font-extrabold leading-tight">Make room for the questions that matter.</h1><p className="mt-5 max-w-md text-base leading-7 text-indigo-100">Bring your study materials together and explore a calmer way to learn, one topic at a time.</p><div className="mt-8 rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur"><p className="text-xs font-semibold text-indigo-100">A little progress adds up</p><div className="mt-4 flex gap-2">{[0,1,2,3,4,5,6].map((x)=><span key={x} className={`h-2 flex-1 rounded-full ${x<5?"bg-cyan-300":"bg-white/20"}`}/>)}</div></div></div>
      <p className="relative text-xs text-indigo-100">Your personal learning workspace, ready when you are.</p>
    </aside>
    <section className="flex items-center justify-center px-5 py-10 sm:px-10"><div className="w-full max-w-md">
      <Link href="/" className="mb-9 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-indigo-700"><ArrowLeft className="h-4 w-4"/> Back to home</Link>
      <div className="mb-7 lg:hidden"><span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white"><GraduationCap/></span><p className="mt-3 font-display text-xl font-extrabold">Syllabus<span className="text-indigo-600">GPT</span></p></div>
      <span className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700"><Sparkles className="h-3.5 w-3.5"/> Secure email sign-in</span>
      <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-slate-950">{stage === "verify" ? "Check your inbox" : mode === "login" ? "Welcome back" : "Create your account"}</h2>
      <p className="mt-2 text-sm leading-6 text-slate-500">{stage === "verify" ? `Enter the six-digit code to ${mode === "login" ? "sign in" : "verify your account"}.` : mode === "login" ? "Sign in to continue to your personal study workspace." : "Create an account to keep your study workspace connected to you."}</p>
      {notice && <p role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm leading-5 text-emerald-800">{notice}</p>}
      {loading ? <p className="mt-6 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-500">Loading secure sign-in…</p> : stage === "email" ? <form onSubmit={requestCode} className="mt-6 space-y-4">
        {mode === "register" && <label className="block text-sm font-semibold text-slate-700">Full name<span className="relative mt-1.5 block"><UserRound className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/><input value={name} onChange={(event)=>setName(event.target.value)} name="name" required minLength={2} autoComplete="name" placeholder="Your name" className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"/></span></label>}
        <label className="block text-sm font-semibold text-slate-700">Email address<span className="relative mt-1.5 block"><Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/><input value={email} onChange={(event)=>setEmail(event.target.value)} name="email" type="email" required autoComplete="email" placeholder="you@example.com" className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"/></span></label>
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <button disabled={pending} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-indigo-600/20 transition hover:-translate-y-0.5 disabled:opacity-60">{pending ? "Sending code…" : "Continue with email"}{!pending && <ArrowRight className="h-4 w-4"/>}</button>
      </form> : <form onSubmit={verifyCode} className="mt-6 space-y-4">
        <label className="block text-sm font-semibold text-slate-700">Six-digit code<input value={code} onChange={(event)=>setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required autoFocus placeholder="000000" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-center font-mono text-xl tracking-[.45em] outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"/></label>
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <button disabled={pending || code.length !== 6} className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-indigo-600/20 disabled:opacity-60">{pending ? "Verifying…" : "Verify and continue"}</button>
        <div className="flex items-center justify-between text-sm"><button type="button" onClick={changeEmail} disabled={pending} className="font-semibold text-slate-500 hover:text-indigo-700">Change email</button><button type="button" onClick={resendCode} disabled={pending || resendSeconds > 0} className="font-semibold text-indigo-600 disabled:text-slate-400">{resendSeconds > 0 ? `Resend in ${resendSeconds}s` : "Resend code"}</button></div>
      </form>}
      {stage === "email" && !loading && <p className="mt-6 text-center text-sm text-slate-500">{mode==="login"?"New to SyllabusGPT?":"Already have an account?"} <button type="button" onClick={()=>{setError("");setNotice("");setMode(mode==="login"?"register":"login");}} className="font-bold text-indigo-600 hover:text-indigo-800">{mode==="login"?"Create an account":"Sign in"}</button></p>}
      {stage === "verify" && <p className="mt-6 text-center text-sm text-slate-500">Need another option? <button type="button" onClick={()=>{void changeEmail();}} className="font-bold text-indigo-600 hover:text-indigo-800">Go back</button></p>}
    </div></section>
  </main>;
}
