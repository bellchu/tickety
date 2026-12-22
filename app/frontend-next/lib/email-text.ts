const limits = { search: 120, subject: 200, body: 50_000 } as const;
type EmailField = keyof typeof limits;

export function emailText(field: EmailField, raw: string) {
  const value = raw.trim();
  const limit = limits[field];
  let length = 0;
  let unsupported = false;
  for (const character of value) {
    length++;
    const code = character.charCodeAt(0);
    if (code === 0 || (field === "subject" && (code < 32 || code === 127))) unsupported = true;
  }
  const missing = field !== "search" && !value;
  const error = missing && raw ? "Enter text other than spaces."
    : unsupported ? "Remove unsupported control characters."
    : length > limit ? `Use at most ${limit.toLocaleString("en-US")} characters.`
    : "";
  return { raw, value, length, limit, error, valid: !missing && !error };
}
