/** Both official HTTPS hosts serve the same production application and API. */
const productionOrigins = ['https://thezawana.com', 'https://www.thezawana.com'];

export function clientOrigins(configured: string | undefined, production: boolean) {
  const origins = (configured === undefined ? ['http://localhost:5173'] : configured.split(','))
    .map(value => value.trim()).filter(Boolean).map(value => {
      // Normalize an origin's trailing slash without admitting URLs with paths,
      // credentials, query parameters or fragments into the allowlist.
      try {
        const url = new URL(value);
        return ['http:', 'https:'].includes(url.protocol) && url.pathname === '/' &&
          !url.username && !url.password && !url.search && !url.hash ? url.origin : value;
      } catch { return value; }
    });
  if (production && origins.some(origin => productionOrigins.includes(origin))) {
    origins.push(...productionOrigins);
  }
  if (!production) origins.push('http://localhost:8081', 'http://127.0.0.1:8081');
  return [...new Set(origins)];
}
