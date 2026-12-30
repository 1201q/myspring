/** "2019-05-14" → "2019.05.14" (API 날짜는 ISO LocalDate 문자열). */
export const formatDate = (iso: string | null) =>
  iso ? iso.slice(0, 10).replaceAll("-", ".") : null;
/** 천 단위 구분 건수: 12,345. */
export const formatCount = (n: number) => n.toLocaleString("ko-KR");
/** 증감용 부호 붙은 건수: +12, -3, 0. */
export const formatDelta = (n: number) => (n > 0 ? "+" : "") + formatCount(n);

/** Keep street numbers and floor/suite pairs together when a popup address wraps. */
export const formatAddress = (address: string) =>
  address
    .replace(/([로길]) +(?=\d+(?:-\d+)?(?:[,\s(]|$))/g, "$1\u00a0")
    .replace(/(\d+층) +(?=[A-Za-z]?\d+(?:-\d+)?호)/g, "$1\u00a0");

/** Display host name without scheme/path/www prefix for external links. */
export function formatHomepageHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  }
}
