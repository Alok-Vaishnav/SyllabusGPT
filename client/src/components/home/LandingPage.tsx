import Link from "next/link";
import {
  ArrowRight, Bookmark, Check, FileText,
  GraduationCap, MessageSquareText, Search, Sparkles, Upload, Clock3, Link2,
  History, Settings2, UserRound, FolderOpen,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import ScrollReveal from "./ScrollReveal";

const features = [
  { icon: Upload, title: "Bring your study files", text: "Keep syllabi, lecture notes, and past papers together in one tidy library." },
  { icon: MessageSquareText, title: "Ask about your material", text: "Explore clear sample explanations linked to pages in your course documents." },
  { icon: Bookmark, title: "Keep useful answers", text: "Save helpful explanations and return to the conversation when you need them." },
  { icon: Search, title: "Find a topic quickly", text: "Search document names and sample passages instead of digging through folders." },
  { icon: Link2, title: "See source references", text: "Review the sample document and page behind each explanation." },
  { icon: Clock3, title: "Return to study history", text: "Pick up earlier conversations and revisit useful study sessions." },
];

const steps = [
  { number: "01", title: "Add your materials", text: "Choose PDFs, DOCX notes, or a plain text syllabus." },
  { number: "02", title: "Organize your library", text: "Keep each course's files together and easy to find." },
  { number: "03", title: "Ask a focused question", text: "Ask about a course concept, a unit, or a past paper." },
  { number: "04", title: "Follow the sources", text: "Review the sample answer and open its cited document page." },
];

const pricingPlans = [
  {
    name: "Standard",
    description: "For individual students",
    price: "$0",
    period: "/month",
    popular: false,
    features: [
      "5 documents storage",
      "Basic AI chat",
      "Document search",
      "Source references",
      "Study history",
    ],
  },
  {
    name: "Premium",
    description: "For serious learners",
    price: "$9",
    period: "/month",
    popular: true,
    features: [
      "50 documents storage",
      "Advanced AI chat",
      "Smart document search",
      "Source references",
      "Unlimited study history",
      "Priority support",
    ],
  },
  {
    name: "Premium +",
    description: "For power users",
    price: "$19",
    period: "/month",
    popular: false,
    features: [
      "Unlimited documents",
      "Advanced AI chat",
      "Smart document search",
      "Source references",
      "Unlimited study history",
      "Priority support",
      "Team collaboration",
    ],
  },
];

const demoNavigation: { icon: LucideIcon; label: string; active: boolean }[] = [
  { icon: MessageSquareText, label: "AI Chat", active: true },
  { icon: FileText, label: "My Documents", active: false },
  { icon: History, label: "Chat History", active: false },
  { icon: UserRound, label: "Profile", active: false },
  { icon: Settings2, label: "Settings", active: false },
];

function PreviewStat({ label, value, icon: Icon, color }: { label: string; value: string; icon: LucideIcon; color: string }) {
  const palette: Record<string, string> = { indigo: "bg-slate-100 text-slate-700", blue: "bg-slate-100 text-slate-700", violet: "bg-slate-100 text-slate-700" };
  return <div className="rounded-xl border border-slate-200 bg-white p-2.5 sm:p-3"><span className="flex items-center justify-between"><span className={`flex h-7 w-7 items-center justify-center rounded-lg ${palette[color]}`}><Icon className="h-3.5 w-3.5" /></span><span className="font-display text-sm font-extrabold text-slate-900">{value}</span></span><span className="mt-2 block truncate text-[7px] font-semibold text-slate-500 sm:text-[8px]">{label}</span></div>;
}

function StepArtwork({ index }: { index: number }) {
  const icons = [Upload, FolderOpen, MessageSquareText, Link2];
  const Icon = icons[index];
  const bars = ["w-3/4", "w-1/2", "w-5/6"];

  return (
    <div aria-hidden="true" className="relative mx-auto aspect-[1.58] w-full max-w-[470px] overflow-hidden rounded-[22px] border border-[#8295ef]/35 bg-gradient-to-br from-[#282b4b] via-[#1d2037] to-[#171724] p-3 shadow-[0_28px_70px_-32px_rgba(61,87,180,.7)] sm:p-4">
      <div className="flex h-full overflow-hidden rounded-xl border border-white/10 bg-[#151622]/90">
        <div className="hidden w-[24%] flex-col gap-3 border-r border-white/10 p-3 sm:flex"><span className="mb-2 flex h-7 w-7 items-center justify-center rounded-lg bg-[#5d68b4] text-white"><Icon className="h-4 w-4" /></span><span className="h-1.5 w-full rounded-full bg-white/15" /><span className="h-1.5 w-4/5 rounded-full bg-white/10" /><span className="h-1.5 w-full rounded-full bg-white/10" /><span className="mt-auto h-12 rounded-lg bg-gradient-to-br from-[#34385f] to-[#202137]" /></div>
        <div className="flex min-w-0 flex-1 flex-col p-3 sm:p-4"><div className="flex items-center justify-between"><span className="h-2 w-24 rounded-full bg-white/25" /><span className="h-6 w-16 rounded-md bg-[#5665bd]" /></div><div className="mt-4 grid flex-1 grid-cols-2 gap-2.5">{bars.map((width, cardIndex) => <div key={cardIndex} className={`rounded-lg border border-white/10 bg-gradient-to-br ${cardIndex === index % 3 ? "from-[#4654a0]/80 to-[#292b4d]" : "from-white/[.06] to-white/[.025]"} p-2.5`}><span className="flex h-6 w-6 items-center justify-center rounded-md bg-white/10 text-[#bfc8ff]"><Icon className="h-3.5 w-3.5" /></span><span className={`mt-3 block h-1.5 ${width} rounded-full bg-white/25`} /><span className="mt-1.5 block h-1 w-2/3 rounded-full bg-white/10" /></div>)}</div></div>
      </div>
      <span className="absolute -bottom-7 -right-5 h-24 w-24 rounded-full bg-[#6178e7]/25 blur-2xl" />
    </div>
  );
}

export default function LandingPage() {
  return <div className="landing-page min-h-screen bg-white text-slate-900">
    <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/90 backdrop-blur-xl">
      <div className="landing-nav-inner mx-auto flex h-[72px] max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="landing-nav-logo-link flex items-center gap-2.5" aria-label="SyllabusGPT home">
          <span className="landing-nav-mark flex h-10 w-10 items-center justify-center rounded-xl bg-slate-800 text-white shadow-md"><GraduationCap className="h-5 w-5" /></span>
          <span className="landing-nav-brand font-display text-lg font-extrabold tracking-tight">Syllabus<span className="text-slate-600">GPT</span></span>
        </Link>
        <nav className="hidden items-center gap-7 md:flex" aria-label="Main navigation">
          <a href="#home" className="landing-nav-link text-xs font-semibold text-slate-500 transition hover:text-slate-800">Home</a>
          <a href="#features" className="landing-nav-link text-xs font-semibold text-slate-500 transition hover:text-slate-800">Features</a>
          <a href="#how-it-works" className="landing-nav-link text-xs font-semibold text-slate-500 transition hover:text-slate-800">How it works</a>
          <a href="#workspace-preview" className="landing-nav-link text-xs font-semibold text-slate-500 transition hover:text-slate-800">Workspace preview</a>
          <a href="#pricing" className="landing-nav-link text-xs font-semibold text-slate-500 transition hover:text-slate-800">Pricing</a>
          <a href="#about" className="landing-nav-link text-xs font-semibold text-slate-500 transition hover:text-slate-800">About</a>
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/login" className="landing-nav-signin hidden rounded-xl px-3 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 sm:inline-flex">Sign in</Link>
          <Link href="/login" className="landing-nav-cta inline-flex items-center gap-2 rounded-xl bg-slate-800 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-slate-900 sm:px-4">Open AI Chat <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
      </div>
    </header>

    <ScrollReveal><main>
      <section id="home" className="relative scroll-mt-24 overflow-hidden">
        <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-4 pb-10 pt-10 sm:px-6 sm:pb-12 sm:pt-12 lg:grid-cols-1 lg:gap-6 lg:px-8 lg:py-12">
          <div className="relative z-10 mx-auto max-w-4xl text-center">
            <h1 className="landing-hero-title landing-hero-reveal landing-hero-reveal--2 animate-fade-slide mt-5 font-display text-[40px] font-extrabold leading-[1.04] tracking-[-0.05em] text-slate-950 sm:text-5xl lg:text-[58px]">Your study files.<br />One smart space.<br /><span className="landing-hero-gradient-text">Clear answers.</span></h1>
            <p className="landing-hero-copy landing-hero-reveal landing-hero-reveal--3 animate-fade-slide mx-auto mt-4 max-w-2xl text-sm leading-7 text-slate-600 sm:text-base">Bring your syllabus, lecture notes and past papers together. Ask questions, explore clear explanations, and follow every answer back to its source.</p>
            <div className="landing-hero-reveal landing-hero-reveal--4 animate-fade-slide mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Link href="/login" className="landing-hero-primary inline-flex items-center justify-center gap-2 rounded-xl bg-slate-800 px-5 py-3.5 text-sm font-bold text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-slate-900">Sign in to try it <ArrowRight className="h-4 w-4" /></Link>
              <a href="#features" className="landing-hero-secondary inline-flex items-center justify-center gap-2 px-4 py-3.5 text-sm font-bold text-slate-700 transition hover:text-slate-900">Explore features <ArrowRight className="h-4 w-4" /></a>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="scroll-mt-24 border-y border-transparent py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8"><div className="mx-auto max-w-2xl text-center"><p className="text-[10px] font-bold tracking-[.18em] text-slate-600 uppercase">A little more focus, a lot less file hunting</p><h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">Everything you need to study from your files</h2><p className="mt-3 text-sm leading-6 text-slate-500">Move naturally from your course material to a question, a useful answer, and the source behind it.</p></div>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{features.map(({ icon: Icon, title, text }, index) => <article key={title} className="landing-feature-card min-h-52 rounded-[22px] border border-slate-200/80 bg-[#fdfdff] p-6 sm:p-7"><span className={`landing-feature-icon flex h-12 w-12 items-center justify-center rounded-xl ${index % 2 ? "bg-slate-100 text-slate-600" : "bg-slate-50 text-slate-700"}`}><Icon className="h-5 w-5" /></span><h3 className="mt-5 font-display text-base font-bold text-slate-800">{title}</h3><p className="mt-2 max-w-md text-sm leading-6 text-slate-500">{text}</p></article>)}</div>
        </div>
      </section>

      <section id="workspace-preview" className="scroll-mt-24 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-[10px] font-bold tracking-[.18em] text-slate-600 uppercase">Workspace Preview – Demo Data</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">A study space built around your documents</h2>
            <p className="mt-3 text-sm leading-6 text-slate-500">Preview how your files, questions, and study history come together. This is sample data; your personal workspace opens after sign-in.</p>
          </div>

          <div className="mx-auto mt-9 max-w-6xl overflow-hidden border border-slate-200 bg-white shadow-[0_24px_80px_-32px_rgba(100,116,139,.15)]">
            <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 sm:px-5"><div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-rose-300" /><span className="h-2.5 w-2.5 rounded-full bg-amber-300" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-300" /><span className="ml-3 text-[9px] font-semibold text-slate-400">SyllabusGPT · study workspace</span></div><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[8px] font-bold tracking-wide text-amber-700">DEMO DATA</span></div>
            <div className="flex min-h-[520px]">
              <aside className="hidden w-[176px] shrink-0 border-r border-slate-100 bg-white p-3 md:block"><div className="mb-5 flex items-center gap-2 px-1"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800 text-white"><GraduationCap className="h-4 w-4" /></span><span className="font-display text-[10px] font-extrabold">Syllabus<span className="text-slate-600">GPT</span></span></div><p className="px-2 pb-2 text-[7px] font-bold tracking-[.16em] text-slate-400">STUDY SPACE</p><div className="space-y-1">{demoNavigation.map(({ icon: Icon, label, active }) => <div key={label} className={`flex items-center gap-2 rounded-lg px-2 py-2 text-[8px] font-semibold ${active ? "bg-slate-100 text-slate-800" : "text-slate-500"}`}><Icon className="h-3.5 w-3.5" />{label}</div>)}</div><div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-2.5"><Sparkles className="h-3.5 w-3.5 text-slate-600" /><p className="mt-2 text-[8px] font-bold text-slate-700">Study smarter</p><p className="mt-1 text-[7px] leading-4 text-slate-500">Files and study sessions, together.</p></div></aside>
              <div className="min-w-0 flex-1 bg-[#f8fafc] p-3 sm:p-5 lg:p-6"><div className="mb-4 flex items-center justify-between"><div><p className="text-[8px] font-bold tracking-[.15em] text-slate-600 uppercase">YOUR STUDY SPACE</p><h3 className="mt-1 font-display text-base font-extrabold text-slate-900 sm:text-xl">Your Personal Study Space</h3><p className="mt-1 text-[8px] text-slate-500 sm:text-[10px]">Everything you need to understand and explore your study materials.</p></div><span className="hidden rounded-xl border border-slate-200 bg-white px-3 py-2 text-[8px] font-semibold text-slate-500 sm:inline-flex">Demo student</span></div>
                <div className="grid grid-cols-3 gap-2 sm:gap-3"><PreviewStat label="Study documents" value="6" icon={FileText} color="indigo" /><PreviewStat label="Questions asked" value="12" icon={MessageSquareText} color="blue" /><PreviewStat label="Saved answers" value="3" icon={Bookmark} color="violet" /></div>
                <div className="mt-3 grid gap-3 lg:grid-cols-[.92fr_1.08fr]">
                  <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4"><div className="mb-3 flex items-center justify-between"><div><p className="text-[9px] font-bold text-slate-800 sm:text-[10px]">Your documents</p><p className="mt-1 text-[7px] text-slate-400">Files and processing status</p></div><span className="rounded-lg bg-slate-100 px-2 py-1 text-[7px] font-bold text-slate-700">+ Add files</span></div><div className="space-y-1.5">{[["Computer Networks.pdf", "48 pages", "Processed"], ["DBMS Notes.pdf", "36 pages", "Processed"], ["Operating Systems.docx", "29 pages", "Processed"], ["Semester Syllabus.txt", "6 pages", "Processing"]].map(([name, pages, state]) => <div key={name} className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-100 px-2 py-2"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600"><FileText className="h-3.5 w-3.5" /></span><span className="min-w-0 flex-1"><span className="block truncate text-[7px] font-bold text-slate-700 sm:text-[8px]">{name}</span><span className="mt-0.5 block text-[7px] text-slate-400">{pages}</span></span><span className={`rounded-full px-1.5 py-1 text-[6px] font-bold ${state === "Processed" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{state}</span></div>)}</div></div>
                  <div className="flex min-h-[255px] flex-col rounded-xl border border-slate-200 bg-white"><div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800 text-white"><Sparkles className="h-3.5 w-3.5" /></span><div><p className="text-[8px] font-bold text-slate-800">Study chat</p><p className="text-[7px] text-slate-400">Sample answer with source references</p></div></div><div className="flex-1 space-y-2.5 p-3"><div className="ml-auto max-w-[88%] rounded-xl rounded-tr-sm bg-slate-800 px-2.5 py-2 text-[7px] leading-4 text-white">Explain normalization in simple terms.</div><div className="max-w-[95%] rounded-xl border border-slate-100 bg-[#fcfcff] p-2.5 text-[7px] leading-4 text-slate-600 sm:text-[8px]"><p><strong className="text-slate-800">Normalization</strong> organizes database tables to reduce repeated data and update problems. Each step aims to store facts in a clear, consistent place.</p><div className="mt-2 flex flex-wrap gap-1"><span className="rounded bg-slate-100 px-1.5 py-1 font-semibold text-slate-700">DBMS Notes · p.21</span><span className="rounded bg-slate-100 px-1.5 py-1 font-semibold text-slate-700">Past Paper · p.7</span></div></div><div className="ml-auto max-w-[88%] rounded-xl rounded-tr-sm bg-slate-800 px-2.5 py-2 text-[7px] text-white">Which normalization form removes transitive dependencies?</div><div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[7px] text-slate-400"><span className="flex-1">Ask about your study files…</span><span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-800 text-white"><ArrowRight className="h-3 w-3" /></span></div></div><div className="border-t border-slate-100 px-3 py-2 text-center text-[7px] text-slate-400">Answers and citations shown here are sample content.</div></div>
                </div>
              </div>
            </div>
          </div>
          <div className="mt-5 flex flex-col items-center justify-center gap-3 text-center sm:flex-row"><p className="text-xs text-slate-500">Like this workspace? Sign in to open your personal AI Chat.</p><Link href="/login" className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-[10px] font-bold text-white hover:bg-indigo-700">Sign in to try it <ArrowRight className="h-3.5 w-3.5" /></Link></div>
        </div>
      </section>

      <section id="how-it-works" className="scroll-mt-24 py-20 sm:py-28"><div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8"><div className="mx-auto max-w-2xl text-center"><p className="text-[10px] font-bold tracking-[.2em] text-indigo-600 uppercase">A simple study loop</p><h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">From file to understanding</h2><Link href="/login" className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-indigo-600 hover:text-indigo-800">Explore the workspace <ArrowRight className="h-3.5 w-3.5" /></Link></div><div className="mt-14 space-y-14 sm:mt-20 sm:space-y-20">{steps.map((step, index) => <article key={step.number} className="grid items-center gap-7 md:grid-cols-2 md:gap-12"><div className={index % 2 ? "md:order-2" : ""}><StepArtwork index={index} /></div><div className={`mx-auto max-w-md ${index % 2 ? "md:order-1" : ""}`}><span className="font-display text-xs font-extrabold tracking-[.2em] text-indigo-500">{step.number}</span><h3 className="mt-3 font-display text-xl font-bold text-slate-900 sm:text-2xl">{step.title}</h3><p className="mt-3 text-sm leading-7 text-slate-500">{step.text}</p></div></article>)}</div></div></section>

      <section id="pricing" className="scroll-mt-24 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-[10px] font-bold tracking-[.18em] text-indigo-400 uppercase">Simple pricing</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">Plans & Pricing</h2>
            <p className="mt-3 text-sm leading-6 text-slate-400">No shady charges, no unexpected shocks! Stick to one flat fee, month after month. No money surprises here!</p>
          </div>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {pricingPlans.map((plan) => (
              <div
                key={plan.name}
                className={`landing-pricing-card relative flex min-h-[480px] flex-col rounded-2xl border p-6 transition duration-300 hover:-translate-y-2 hover:shadow-[0_24px_60px_-28px_rgba(244,92,139,.45)] sm:min-h-[500px] ${
                  plan.popular
                    ? "border-rose-400/60 shadow-lg shadow-rose-500/20"
                    : "border-slate-700"
                }`}
              >
                {plan.popular && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-red-500 px-3 py-1 text-[10px] font-bold text-white">
                    POPULAR
                  </span>
                )}
                <div className="mb-4">
                  <h3 className="font-display text-lg font-bold text-white">{plan.name}</h3>
                  <p className="mt-1 text-xs text-slate-400">{plan.description}</p>
                </div>
                <div className="mb-6">
                  <span className="font-display text-3xl font-extrabold text-white">{plan.price}</span>
                  <span className="text-sm text-slate-400">{plan.period}</span>
                </div>
                <ul className="mb-6 space-y-3">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-center gap-2 text-xs text-slate-300">
                      <Check className="h-4 w-4 text-emerald-400" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/login"
                  className={`mt-auto inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition ${
                    plan.popular
                      ? "bg-red-500 text-white hover:bg-red-600"
                      : "bg-white text-slate-900 hover:bg-slate-100"
                  }`}
                >
                  Get Started <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="about" className="scroll-mt-24 px-4 pb-16 sm:px-6 sm:pb-20 lg:px-8"><div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 rounded-[28px] bg-gradient-to-r from-indigo-700 via-indigo-600 to-blue-600 p-7 text-white shadow-xl shadow-indigo-950/10 sm:flex-row sm:items-center sm:p-10"><div><p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[9px] font-bold"><Sparkles className="h-3 w-3" /> READY WHEN YOU ARE</p><h2 className="mt-3 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Make Your Study Materials Work Smarter.</h2><p className="mt-2 max-w-xl text-xs leading-5 text-indigo-100">Explore the sample workspace, then sign in to open your personal study space.</p></div><Link href="/login" className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-5 py-3 text-xs font-bold text-indigo-700 shadow-sm transition hover:-translate-y-0.5 hover:bg-indigo-50">Start Your Study Journey <ArrowRight className="h-4 w-4" /></Link></div></section>
    </main></ScrollReveal>
    <footer className="border-t border-slate-200 bg-white"><div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-7 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8"><span className="font-display font-bold text-slate-700">Syllabus<span className="text-indigo-600">GPT</span> · A focused space for curious students</span><nav className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Footer"><a href="#about" className="hover:text-indigo-700">About</a><a href="#features" className="hover:text-indigo-700">Features</a><a href="mailto:hello@syllabusgpt.example" className="hover:text-indigo-700">Contact</a><a href="#privacy" className="hover:text-indigo-700">Privacy Policy</a><a href="#terms" className="hover:text-indigo-700">Terms of Service</a></nav><span className="text-[10px]">Preview responses and document references are simulated.</span></div></footer>
  </div>;
}
