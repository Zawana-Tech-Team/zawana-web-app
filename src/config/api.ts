/** Public production pages must never inherit a developer's local API target. */
export function resolveApiBase(
  configured: string | undefined,
  origin: string,
  production: boolean,
) {
  const fallback = production ? "/api" : "http://localhost:8000/api";
  const candidate = configured?.trim() || fallback;
  try {
    const page = new URL(origin),
      target = new URL(candidate, page);
    const local = (host: string) =>
      /^(?:localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[?::1\]?)$/i.test(host) ||
      host.endsWith(".localhost");
    if (
      !["http:", "https:"].includes(target.protocol) ||
      target.username ||
      target.password ||
      target.search ||
      target.hash
    )
      return fallback;
    if (
      production &&
      !local(page.hostname) &&
      (local(target.hostname) ||
        (page.protocol === "https:" && target.protocol !== "https:"))
    )
      return "/api";
    // Both production aliases serve this SPA/API. Avoid an unnecessary CORS
    // boundary when an installed www client inherits a bare-domain build URL.
    if (
      production &&
      target.origin !== page.origin &&
      target.protocol === page.protocol &&
      target.port === page.port &&
      target.hostname.replace(/^www\./, "") ===
        page.hostname.replace(/^www\./, "")
    )
      return target.pathname.replace(/\/$/, "");
    return candidate.startsWith("/") && !candidate.startsWith("//")
      ? target.pathname.replace(/\/$/, "")
      : target.href.replace(/\/$/, "");
  } catch {
    return fallback;
  }
}
