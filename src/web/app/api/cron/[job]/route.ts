import { NextRequest, NextResponse } from "next/server";
import { withRoute, HttpError } from "@/lib/server/http";
import { CRON_JOBS, cronAuthorized, isCronJob, runCronJob } from "@/lib/server/cron/jobs";

// POST /api/cron/:job — run a scheduled job. Auth is a bearer token equal to
// CRON_SECRET; with no CRON_SECRET set the endpoint always 401s (jobs never
// run by accident). An external scheduler (k8s CronJob / crontab / GH
// Actions) calls this — see docs/deploy/DEPLOY.md.
export const POST = withRoute<{ job: string }>(async (req: NextRequest, ctx) => {
  if (!cronAuthorized(req.headers.get("authorization"))) throw new HttpError(401, "Unauthorized");
  const { job } = await ctx.params;
  if (!isCronJob(job)) throw new HttpError(404, `Unknown job. Known: ${CRON_JOBS.join(", ")}`);
  return NextResponse.json(await runCronJob(job));
});
