const DATA_PREFIX = "/data/";

function readEnv(key: "VITE_DATA_BASE_URL" | "BASE_URL"): string | undefined {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  return env?.[key];
}

/**
 * Resolves static `/data/...` paths against an optional external CDN/R2 origin
 * (`VITE_DATA_BASE_URL`). Non-`/data/` paths (such as `/api/...` or absolute URLs)
 * are returned untouched.
 */
export function resolveDataUrl(
  path: string,
  externalBase?: string,
  appBase = "/",
): string {
  if (!path.startsWith(DATA_PREFIX)) {
    return path;
  }
  const trimmedExternal = externalBase?.trim().replace(/\/+$/, "");
  if (trimmedExternal) {
    return `${trimmedExternal}${path}`;
  }
  const normalizedBase = appBase.replace(/\/+$/, "");
  return normalizedBase ? `${normalizedBase}${path}` : path;
}

/** Resolves a static `/data/...` path using the active Vite environment. */
export function dataUrl(path: string): string {
  return resolveDataUrl(path, readEnv("VITE_DATA_BASE_URL"), readEnv("BASE_URL") ?? "/");
}
