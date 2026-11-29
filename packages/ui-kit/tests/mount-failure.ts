/**
 * Mount runs in a microtask, so a throw from it lands on `uncaughtException`
 * with no caller to catch it. Vitest's own handler would fail the run, so it
 * steps aside for the flush and the errors are returned instead.
 */
export async function captureMountFailure(
  trigger: () => void
): Promise<unknown[]> {
  const prior = process.listeners('uncaughtException');
  for (const listener of prior) process.off('uncaughtException', listener);

  const escaped: unknown[] = [];
  const capture = (error: unknown): void => void escaped.push(error);
  process.on('uncaughtException', capture);

  try {
    trigger();
    await Promise.resolve();
    await new Promise(resolve => setTimeout(resolve, 0));
  } finally {
    process.off('uncaughtException', capture);
    for (const listener of prior) process.on('uncaughtException', listener);
  }

  return escaped;
}
