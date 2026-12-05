/**
 * Extra hostnames the development server accepts, from a comma-separated
 * `ALLOWED_DEV_ORIGINS` value such as `192.168.0.103,my-laptop.local`.
 *
 * Next.js blocks dev resources, including the HMR WebSocket, for any host other
 * than localhost. In Next 16 the page does not hydrate without that socket, so
 * opening the dev server through a LAN address leaves every button inert.
 * Allowing a host is opt-in, so other machines on the network get no access by
 * default. Production builds ignore this setting.
 *
 * Next.js matches hostnames only, so a scheme, port or path is stripped:
 * `http://192.168.0.103:3002/` becomes `192.168.0.103`.
 */
export function parseAllowedDevOrigins(value: string | undefined): string[] {
  if (!value) return [];
  const hosts = value
    .split(",")
    .map((entry) =>
      entry
        .trim()
        .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
        .replace(/[/?#].*$/, "")
        .replace(/:\d+$/, "")
        .toLowerCase(),
    )
    .filter((host) => host.length > 0);
  return [...new Set(hosts)];
}
