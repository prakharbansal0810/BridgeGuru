"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { LearningProgressView } from "@/components/LearningProgressView";
import { api, type LearnerProgress } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function InstructorLearnerProgressPage() {
  const router = useRouter();
  const { learnerId } = useParams<{ learnerId: string }>();
  const { hasRole, loading } = useSession();
  const [progress, setProgress] = useState<LearnerProgress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(() => api.instructorLearnerProgress(decodeURIComponent(learnerId)).then(setProgress, setError), [learnerId]);
  useEffect(() => { if (!loading && !hasRole("instructor")) router.replace("/register/instructor"); }, [hasRole, loading, router]);
  useEffect(() => { if (hasRole("instructor")) load(); }, [hasRole, load]);
  if (!hasRole("instructor")) return null;
  if (error) return <ErrorPanel error={error} />;
  if (!progress) return <p className="small dim">Loading learner context…</p>;
  return <><div className="phead"><span className="lab">Instructor learner context</span><h1>{progress.learner.displayName}</h1><p className="sub">Use this evidence to adapt your lesson. Statuses are explainable suggestions, not universal judgements or replacements for your assessment.</p><Link className="btn btn-q btn-sm" href="/instructor-dashboard" style={{ marginTop: "var(--s3)" }}>← Teaching workspace</Link></div><LearningProgressView progress={progress} instructorView/></>;
}
