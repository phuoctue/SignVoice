const sessionTimeFormat = (locale: string) => new Intl.DateTimeFormat(locale, {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function maskSessionIp(raw: string): string {
  // A proxied request may store a comma-separated forwarded list; the first entry is the client address.
  const value = raw.split(",")[0].trim().replace(/^::ffff:/i, "");
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) && value.split('.').every(part => Number(part) <= 255)) return value.split('.').slice(0,3).join('.') + '.xxx';
  if (/^[a-f0-9:]+$/i.test(value) && value.includes(':')) return value.split(':').slice(0,2).join(':') + ':…';
  return "";
}

/** Shortens long raw User-Agent strings into a compact "Device · Browser" label. */
export function formatDeviceLabel(raw: string): string {
  const value = raw.trim();
  if (!value) return "Không rõ thiết bị";
  if (!/Mozilla\/|AppleWebKit|Gecko\/|Chrome\/|Safari\/|Firefox\/|Edg\//i.test(value)) {
    return value;
  }

  const os = /iPhone/i.test(value)
    ? "iPhone"
    : /iPad/i.test(value)
      ? "iPad"
      : /Android/i.test(value)
        ? "Android"
        : /Windows/i.test(value)
          ? "Windows"
          : /Mac OS X|Macintosh/i.test(value)
            ? "macOS"
            : /Linux|X11/i.test(value)
              ? "Linux"
              : "";

  const browser = /EdgA?|EdgiOS|Edge\//i.test(value)
    ? "Edge"
    : /OPR\/|Opera/i.test(value)
      ? "Opera"
      : /FxiOS|Firefox\//i.test(value)
        ? "Firefox"
        : /CriOS|Chrome\//i.test(value)
          ? "Chrome"
          : /Safari\//i.test(value)
            ? "Safari"
            : "";

  if (os && browser) return `${os} · ${browser}`;
  return os || browser || value;
}

/** Formats an ISO timestamp into readable local date and 24-hour time. */
export function formatSessionTime(raw: string, locale = "en-GB"): string {
  const value = raw.trim();
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return sessionTimeFormat(locale).format(parsed).replace(", ", " · ");
}
