const sessionTimeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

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
export function formatSessionTime(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return sessionTimeFormat.format(parsed).replace(", ", " · ");
}
