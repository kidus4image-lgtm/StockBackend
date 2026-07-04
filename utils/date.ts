export const getStartOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
export const getEndOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

export const getStartOfWeek = (now: Date) => {
  const d = new Date(now);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  return getStartOfDay(new Date(d.getFullYear(), d.getMonth(), diff));
};

export const getEndOfWeek = (startOfWeek: Date) =>
  getEndOfDay(new Date(startOfWeek.getTime() + 6 * 24 * 60 * 60 * 1000));

export function computeInvoiceStatus(
  inv: { status: string; remainingPayment: number; paymentDate?: Date | null },
  referenceDate?: Date
): string {
  const now = referenceDate || new Date();
  const startOfToday = getStartOfDay(now);
  const endOfToday = getEndOfDay(now);

  if (inv.status === 'Void') return 'Void';
  if (inv.status === 'Paid' || inv.remainingPayment <= 0) return 'Paid';

  if (inv.paymentDate) {
    const payDate = new Date(inv.paymentDate);
    if (payDate < startOfToday) {
      const diffMs = startOfToday.getTime() - payDate.getTime();
      const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
      return diffDays > 7 ? 'Critical' : 'Overdue';
    }

    const weekStart = getStartOfWeek(now);
    const weekEnd = getEndOfWeek(weekStart);

    if (payDate >= startOfToday && payDate <= endOfToday) return 'Today';
    if (payDate > endOfToday && payDate <= weekEnd) return 'This Week';
  }

  return 'Upcoming';
}

export function enrichInvoicesWithStatus(invoices: any[], referenceDate?: Date) {
  return invoices.map((inv: any) => ({
    ...inv,
    computedStatus: computeInvoiceStatus(inv, referenceDate),
  }));
}
