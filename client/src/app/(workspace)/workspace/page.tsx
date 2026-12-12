import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import WorkspaceClient from "./WorkspaceClient";

function WorkspaceLoading() {
  return <main className="grid min-h-screen place-items-center bg-[#fafaff]"><div className="rounded-2xl border border-slate-200 bg-white px-6 py-5 text-sm font-semibold text-slate-600 shadow-sm">Checking your sign-in…</div></main>;
}

async function ProtectedWorkspace() {
  const { userId } = await auth();
  if (!userId) redirect("/login?redirect_url=%2Fworkspace");
  return <WorkspaceClient />;
}

export default function WorkspacePage() {
  return <Suspense fallback={<WorkspaceLoading />}><ProtectedWorkspace /></Suspense>;
}
