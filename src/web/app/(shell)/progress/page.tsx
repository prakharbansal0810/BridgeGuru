"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { LearningProgressView } from "@/components/LearningProgressView";
import { api, type LearnerProgress } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function ProgressPage() {
  const router = useRouter();
  const { hasRole, loading } = useSession();
  const [progress, setProgress] = useState<LearnerProgress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(() => api.learnerProgress().then(setProgress, setError), []);
  useEffect(() => { if (!loading && !hasRole("learner")) router.replace("/auth"); }, [hasRole, loading, router]);
  useEffect(() => { if (hasRole("learner")) load(); }, [hasRole, load]);
  if (!hasRole("learner")) return null;
  if (error) return <ErrorPanel error={error} />;
  if (!progress) return <p className="small dim">Building your learning path…</p>;
  return <><div className="phead"><span className="lab">My learning</span><h1>Progress and next steps</h1><p className="sub">A transparent view of foundations, instructor lessons, bidding decisions and placement evidence—not a hidden proficiency score.</p></div><LearningProgressView progress={progress}/></>;
}
