/** رقم الطلب المعروض للعميل: R-24060 */
export function formatRfqCode(seq: number): string {
  return `R-${String(seq).padStart(5, '0')}`;
}

/** رقم العرض المعروض للعميل: Q-1042 */
export function formatOfferCode(seq: number): string {
  return `Q-${String(seq).padStart(4, '0')}`;
}
