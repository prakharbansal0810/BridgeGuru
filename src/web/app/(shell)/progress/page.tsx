"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { LearningProgressView } from "@/components/LearningProgressView";
import { api, type LearnerProgress } from "@/lib/api";
import { useSession } from "@/lib/session";
import { RoleNotice } from "@/components/RoleNotice";

export default function ProgressPage() {
  const router = useRouter();
  const { hasRole, isSignedIn, loading } = useSession();
  const [progress, setProgress] = useState<LearnerProgress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(() => api.learnerProgress().then(setProgress, setError), []);
  useEffect(() => { if (!loading && !isSignedIn) router.replace("/auth"); }, [isSignedIn, loading, router]);
  useEffect(() => { if (hasRole("learner")) load(); }, [hasRole, load]);
  if (loading || !isSignedIn) return null;
  if (!hasRole("learner")) return <RoleNotice feature="Your progress" />;
  if (error) return <ErrorPanel error={error} />;
  if (!progress) return <p className="small dim">Building your learning path…</p>;
  return <><div className="phead"><span className="lab">My learning</span><h1>Progress and next steps</h1><p className="sub">Your guided path: foundations, instructor lessons, bidding decisions and placement evidence — what to learn next and why. For your card-play weaknesses and the drills that target them, see <Link href="/improve">My game</Link>.</p></div><LearningProgressView progress={progress}/></>;
}
