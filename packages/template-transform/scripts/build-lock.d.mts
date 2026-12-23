export function livesIn(
  pid: number,
  options?: { group?: boolean; proc?: string; between?: () => void }
): boolean;
export function acquireLock(
  dir: string,
  options?: { timeout?: number; onTimeout?: () => void }
): (marked?: boolean) => void;
