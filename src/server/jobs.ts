import "server-only";

import { Queue, Worker } from "bullmq";

import { logger } from "@/lib/logger";
import { sendEmail, type Email } from "@/lib/mailer";
import { connectRedis, redis, redisEnabled } from "@/server/redis";
import { deleteObject, deletePrefix } from "@/server/s3";

/**
 * Work that need not finish before the person gets their answer. With Redis it is queued and
 * retried until it succeeds; without, it runs right away, once.
 *
 * Every job must be safe to run twice: a retry may follow a run that half succeeded.
 */
type Jobs = {
  email: Email;
  "delete-object": { bucket: string; key: string };
  /** Everything stored under a key prefix, such as all files of someone who left. */
  "delete-prefix": { bucket: string; prefix: string };
};

const handlers: { [Name in keyof Jobs]: (data: Jobs[Name]) => Promise<void> } = {
  email: sendEmail,
  "delete-object": ({ bucket, key }) => deleteObject(bucket, key),
  "delete-prefix": ({ bucket, prefix }) => deletePrefix(bucket, prefix),
};

const run = <Name extends keyof Jobs>(name: Name, data: Jobs[Name]) => handlers[name](data);

const QUEUE = "finance";
const globalForJobs = globalThis as unknown as { queue?: Queue; worker?: Worker };

/** Hands over a job. Never throws: what it belongs to has already happened. */
export async function enqueue<Name extends keyof Jobs>(name: Name, data: Jobs[Name]) {
  const connection = redis();
  // While Redis is down the queue would wait for it, so the job runs here instead.
  if (connection?.status === "ready") {
    try {
      globalForJobs.queue ??= new Queue(QUEUE, { connection });
      await globalForJobs.queue.add(name, data, {
        attempts: 5,
        backoff: { type: "exponential", delay: 5_000 },
        removeOnComplete: true,
        removeOnFail: { age: 24 * 60 * 60 },
      });
      return;
    } catch (error) {
      logger.warn({ err: error, job: name }, "could not queue the job; running it now");
    }
  }
  try {
    await run(name, data);
  } catch (error) {
    logger.warn({ err: error, job: name }, "job failed");
  }
}

/** Works through the queue inside this server process. Called once, when the server starts. */
export function startWorker() {
  if (!redisEnabled || globalForJobs.worker) return;
  // Opened now, so the first job finds the connection ready.
  redis();
  globalForJobs.worker = new Worker(QUEUE, (job) => run(job.name as keyof Jobs, job.data), {
    // A worker waits for jobs, so its connection never gives up.
    connection: connectRedis({ maxRetriesPerRequest: null }),
  });
  globalForJobs.worker.on("failed", (job, error) => logger.warn({ err: error, job: job?.name, attempt: job?.attemptsMade }, "job failed"));
  globalForJobs.worker.on("error", () => {}); // The connection logs it.
  logger.info("background jobs run through redis");
}
