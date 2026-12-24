// Two ways of not letting one slow or dead source hold back the other.

/**
 * Runs `attempts` in order of preference and gives back the first usable answer. The next one starts
 * when the one before it fails, has nothing, or simply hasn't answered within `patienceMs` - so a
 * source that hangs costs a few seconds, not its whole time limit. Nothing usable: null.
 */
export function firstUsable<T>(attempts: Array<() => Promise<T>>, usable: (value: T) => boolean, patienceMs: number): Promise<T | null> {
  return new Promise((resolve) => {
    let started = 0;
    let finished = 0;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: T | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const startNext = () => {
      clearTimeout(timer);
      if (settled || started >= attempts.length) return;
      const run = attempts[started++];
      if (started < attempts.length) timer = setTimeout(startNext, patienceMs);
      run()
        .catch(() => null)
        .then((value) => {
          finished++;
          if (value != null && usable(value)) finish(value);
          else if (finished === attempts.length) finish(null);
          // Only when nothing else is still running - otherwise the timer decides.
          else if (finished === started) startNext();
        });
    };
    if (attempts.length) startNext();
    else finish(null);
  });
}

/**
 * Waits for every promise, but once one of them has a usable answer the rest get only `graceMs`
 * more. Answers come back in the original order; failed and late ones are left out.
 */
export function collectWithGrace<T>(promises: Array<Promise<T>>, usable: (value: T) => boolean, graceMs: number): Promise<T[]> {
  return new Promise((resolve) => {
    const answers = new Map<number, T>();
    let pending = promises.length;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      clearTimeout(timer);
      resolve([...answers.keys()].sort((a, b) => a - b).map((i) => answers.get(i) as T));
    };
    if (!pending) finish();
    promises.forEach((promise, i) =>
      promise
        .then((value) => {
          answers.set(i, value);
          if (usable(value)) timer ??= setTimeout(finish, graceMs);
        })
        .catch(() => {})
        .then(() => {
          if (--pending === 0) finish();
        })
    );
  });
}
