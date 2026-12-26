export function isChatNetworkError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /failed to fetch|networkerror|load failed|abort|timeout|network request failed|сеть оборвалась/i.test(
    message,
  );
}

export function chatNetworkError(): Error {
  return new Error("Сеть оборвалась. Нажмите «Отправить» ещё раз.");
}

export async function fetchChat(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();
  const mutating = method !== "GET" && method !== "HEAD";
  const attempts = mutating ? 1 : 2;
  const timeoutMs = mutating ? 25_000 : 18_000;
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(input, {
        ...init,
        credentials: init?.credentials ?? "include",
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      return res;
    } catch (err) {
      window.clearTimeout(timer);
      last = err;
      if (i + 1 < attempts) {
        await new Promise((r) => window.setTimeout(r, 400));
      }
    }
  }
  throw isChatNetworkError(last) ? chatNetworkError() : last instanceof Error ? last : chatNetworkError();
}
