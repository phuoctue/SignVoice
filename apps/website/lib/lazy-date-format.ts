/** The first vi-VN formatter loads locale data for tens of milliseconds, so modules create theirs on first use. */
export function lazyDateFormat(options: Intl.DateTimeFormatOptions) {
  let format: Intl.DateTimeFormat | undefined;
  return () => (format ??= new Intl.DateTimeFormat("vi-VN", options));
}
