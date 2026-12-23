/** Display an integer minor-unit amount. The decimal is built from the integer, never by float maths. */
export function formatMinor(amountMinor: number, currency: string): string {
  const format = new Intl.NumberFormat("en-NG", { style: "currency", currency });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  const abs = Math.abs(amountMinor).toString().padStart(digits + 1, "0");
  const decimal = digits === 0 ? abs : `${abs.slice(0, -digits)}.${abs.slice(-digits)}`;
  return format.format(`${amountMinor < 0 ? "-" : ""}${decimal}` as unknown as number);
}
