/** Keep a promise alive after the HTTP response (Vercel waitUntil, else fire-and-forget). */
export function deferWork(task: Promise<unknown>): void {
  void import("@vercel/functions")
    .then((mod) => {
      if (typeof mod.waitUntil === "function") {
        mod.waitUntil(task);
        return;
      }
      void task;
    })
    .catch(() => {
      void task;
    });
  void task.catch((err) => console.error("[deferWork]", err));
}
