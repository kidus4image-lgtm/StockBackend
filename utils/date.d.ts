export declare const getStartOfDay: (d: Date) => Date;
export declare const getEndOfDay: (d: Date) => Date;
export declare const getStartOfWeek: (now: Date) => Date;
export declare const getEndOfWeek: (startOfWeek: Date) => Date;
export declare function computeInvoiceStatus(inv: {
    status: string;
    remainingPayment: number;
    paymentDate?: Date | null;
}, referenceDate?: Date): string;
export declare function enrichInvoicesWithStatus(invoices: any[], referenceDate?: Date): any[];
//# sourceMappingURL=date.d.ts.map