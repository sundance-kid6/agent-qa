import { queueDue, drainQueue, type RunDeps } from "./runner.server";
declare global {
  var qaScheduler: ReturnType<typeof setInterval> | undefined;
  var qaSchedulerTicking: boolean | undefined;
}
export async function schedulerTick(deps: RunDeps) {
  if (global.qaSchedulerTicking) return;
  global.qaSchedulerTicking = true;
  try {
    await queueDue();
    await drainQueue(deps);
  } finally {
    global.qaSchedulerTicking = false;
  }
}
export function startQAScheduler(deps: RunDeps) {
  if (process.env.QA_SCHEDULER_ENABLED !== "1" || global.qaScheduler) return;
  global.qaScheduler = setInterval(() => {
    void schedulerTick(deps).catch(() =>
      console.error(
        "Agent QA scheduler tick failed; saved jobs remain recoverable.",
      ),
    );
  }, 60000);
  global.qaScheduler.unref();
}
