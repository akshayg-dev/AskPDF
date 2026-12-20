export const isQueueInstanceReady = async (queue) => {
  if (!queue) return false;
  try {
    await queue.getJobCounts();
    return true;
  } catch {
    return false;
  }
};

export const isWorkerInstanceReady = async (worker) => {
  if (!worker) return false;
  try {
    await worker.waitUntilReady();
    return worker.isRunning();
  } catch {
    return false;
  }
};
