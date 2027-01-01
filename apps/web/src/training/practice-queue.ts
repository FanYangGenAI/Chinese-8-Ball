import type { PersistTrial } from "./persist";

export function enqueuePracticeTrial(
  queue: PersistTrial[],
  trial: PersistTrial,
): PersistTrial[] {
  return [...queue, trial];
}

export function dequeuePracticeTrial(queue: PersistTrial[]): PersistTrial[] {
  return queue.slice(1);
}

export async function flushPracticeQueue(options: {
  queue: PersistTrial[];
  ensureSession: () => Promise<void>;
  postTrial: (trial: PersistTrial) => Promise<void>;
}): Promise<PersistTrial[]> {
  await options.ensureSession();
  let remaining = [...options.queue];
  while (remaining.length > 0) {
    await options.postTrial(remaining[0]);
    remaining = dequeuePracticeTrial(remaining);
  }
  return remaining;
}
