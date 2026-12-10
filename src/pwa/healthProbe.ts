/** Health reads are anonymous, uncached and bounded, including body reads on Safari. */
export async function probeBackend(
  url: string,
  fetcher: typeof fetch = fetch,
  timeoutMs = 8000,
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(url, {
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (response.headers.get('X-Zawana-Transport-Error') === '1') throw new TypeError('No network response.');
    if (
      !response.ok ||
      !response.headers.get("content-type")?.includes("application/json")
    )
      return "backend-unavailable" as const;
    try {
      const body = await response.json();
      return body?.ok === true && body.service === "zawana-api"
        ? true
        : ("backend-unavailable" as const);
    } catch {
      return "backend-unavailable" as const;
    }
  } finally {
    clearTimeout(timeout);
  }
}
