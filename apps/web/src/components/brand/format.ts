/** Format an amount stored as integer halalas as "670 ر.س" (Western digits, per the spec). */
export function formatSar(halalas: number): string {
  const riyals = halalas / 100;
  const n = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: Number.isInteger(riyals) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(riyals);
  return `${n} ر.س`;
}
export function formatSarNumber(halalas: number): string {
  return formatSar(halalas).replace(' ر.س', '');
}
