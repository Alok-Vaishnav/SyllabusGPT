"use client";

import { useEffect } from "react";
import { useUser } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import DashboardApp from "@/components/home/DashboardApp";
import type { WorkspaceUser } from "@/types/auth";

export default function WorkspaceClient() {
  const router = useRouter();
  const { isLoaded, isSignedIn, user } = useUser();

  useEffect(() => {
    if (isLoaded && !isSignedIn) {
      router.replace("/login?redirect_url=%2Fworkspace");
    }
  }, [isLoaded, isSignedIn, router]);

  if (!isLoaded || !isSignedIn || !user) {
    return (
      <main className="study-dashboard grid min-h-screen place-items-center bg-workspace-background">
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-5 text-sm font-semibold text-slate-600 shadow-sm">
          Checking your sign-in…
        </div>
      </main>
    );
  }

  const email = user.primaryEmailAddress?.emailAddress ?? "";
  const profile: WorkspaceUser = {
    id: user.id,
    name:
      user.fullName?.trim() ||
      user.firstName?.trim() ||
      email.split("@")[0] ||
      "Student",
    email,
  };

  return <DashboardApp user={profile} isAuthenticated />;
}
