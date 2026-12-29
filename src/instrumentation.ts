import { env } from "@/env";
import { initMonitoring } from "@/lib/monitoring";

export { onRequestError } from "@/lib/monitoring-server";

export async function register() {
  initMonitoring({ tracesSampleRate: env.ERROR_TRACKING_TRACES_SAMPLE_RATE });
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { startFilePurge } = await import("@/server/files");
    startFilePurge();
  }
  // Node only, and only with Redis: the queue's libraries don't run elsewhere.
  if (process.env.NEXT_RUNTIME === "nodejs" && env.REDIS_URL) {
    const { startWorker } = await import("@/server/jobs");
    startWorker();
  }
}
