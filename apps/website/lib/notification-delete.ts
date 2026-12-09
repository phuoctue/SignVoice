type Deletion = {hide: () => void; restore: () => void; commit: () => Promise<void>; signal?: AbortSignal};

/** Keep the document on the server during the five-second undo window. */
export function stageNotificationDelete({hide, restore, commit, signal}: Deletion) {
  let pending = true;
  let finish: () => void = () => {};
  let timer: ReturnType<typeof setTimeout>;
  const undo = () => {
    if (!pending) return;
    pending = false;
    clearTimeout(timer);
    signal?.removeEventListener('abort', undo);
    restore();
    finish();
  };
  const done = new Promise<void>((resolve, reject) => {
    finish = resolve;
    hide();
    timer = setTimeout(() => {
      pending = false;
      signal?.removeEventListener('abort', undo);
      void commit().then(resolve, error => {restore(); reject(error);});
    }, 5000);
    signal?.addEventListener('abort', undo, {once: true});
    if (signal?.aborted) undo();
  });
  return {undo, done};
}
