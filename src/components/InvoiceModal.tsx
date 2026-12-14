import { Printer, X } from 'lucide-react';
import type { Order, PosSale, StoreSettings } from '../types.ts';
import { formatRupees } from '../lib/format.ts';

interface InvoiceModalProps {
  settings: StoreSettings | null;
  order?: Order | null;
  posSale?: PosSale | null;
  onClose: () => void;
}

export function InvoiceModal({ settings, order, posSale, onClose }: InvoiceModalProps) {
  if (!order && !posSale) return null;

  const storeName = settings?.storeName || 'Saara Super Mart';
  const storeAddress = settings?.address || '42 Avinashi Road, Tiruppur, Tamil Nadu 641602';
  const storePhone = settings?.whatsappNumber || '+91 9363289822';
  const storeGstin = settings?.gstin || 'Configured in Store Settings';

  const docNumber = order ? order.orderNumber : posSale!.billNumber;
  const docDate = new Date(order ? order.createdAt : posSale!.createdAt).toLocaleString('en-IN');
  const customerName = order ? order.customerName : posSale!.customerName;
  const customerPhone = order ? order.customerPhone : posSale!.customerPhone;
  const items = order ? order.items : posSale!.items;
  const subtotal = order ? order.subtotalPaise : posSale!.subtotalPaise;
  const discount = order
    ? order.discountPaise + order.loyaltyDiscountPaise
    : posSale!.discountPaise;
  const delivery = order ? order.deliveryChargePaise : 0;
  const gstTotal = order ? order.gstTotalPaise : posSale!.gstTotalPaise;
  const cgst = Math.round(gstTotal / 2);
  const sgst = gstTotal - cgst;
  const total = order ? order.totalPaise : posSale!.totalPaise;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-[#E5E2DC] rounded-xl max-w-2xl w-full shadow-lg overflow-hidden">
        <div className="no-print flex items-center justify-between px-6 py-4 border-b border-[#E5E2DC] bg-[#FAF9F6]">
          <h3 className="text-base font-semibold text-[#1A1916]">
            {order ? 'Tax Invoice' : 'POS Retail Receipt'} — {docNumber}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#14532D] rounded-lg hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              Print Invoice
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-[#57534E] hover:text-[#1A1916] rounded-lg"
              aria-label="Close invoice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-8 space-y-6 text-sm text-[#1A1916]">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#E5E2DC] pb-5">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#1A1916]">{storeName}</h2>
              <p className="text-xs text-[#57534E] mt-1">{storeAddress}</p>
              <p className="text-xs text-[#57534E] mt-0.5">
                Phone / WhatsApp: {storePhone} · GSTIN: {storeGstin}
              </p>
            </div>
            <div className="sm:text-right">
              <div className="text-xs text-[#57534E]">Document No.</div>
              <div className="font-mono font-semibold text-base tabular-nums">{docNumber}</div>
              <div className="text-xs text-[#57534E] mt-1">{docDate}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <div className="text-[#57534E]">Billed To</div>
              <div className="font-semibold text-sm mt-0.5">{customerName}</div>
              {customerPhone && <div className="text-[#57534E] mt-0.5">{customerPhone}</div>}
              {order?.deliveryAddress && (
                <div className="text-[#57534E] mt-0.5">{order.deliveryAddress}</div>
              )}
            </div>
            <div className="sm:text-right">
              <div className="text-[#57534E]">Payment & Status</div>
              <div className="font-medium mt-0.5">
                Method: {(order ? order.paymentMethod : posSale!.paymentMethod).toUpperCase()}
              </div>
              {order && (
                <div className="text-[#57534E] mt-0.5">
                  Order Status: {order.status.replace(/_/g, ' ')} · Payment: {order.paymentStatus}
                </div>
              )}
            </div>
          </div>

          <div className="border border-[#E5E2DC] rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#FAF9F6] border-b border-[#E5E2DC] text-[#57534E]">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Item</th>
                  <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                  <th className="py-2.5 px-3 font-medium text-right">Rate</th>
                  <th className="py-2.5 px-3 font-medium text-right">GST</th>
                  <th className="py-2.5 px-3 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E2DC]">
                {items.map((item, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#1A1916]">{item.productName}</div>
                      <div className="text-[11px] text-[#57534E] font-mono">{item.sku}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{item.qty}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatRupees(item.unitPricePaise)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {item.gstRatePercent}% ({formatRupees(item.taxPaise)})
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-medium tabular-nums">
                      {formatRupees(item.lineTotalPaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col sm:flex-row justify-between gap-4 pt-2">
            <div className="text-xs text-[#57534E] space-y-1">
              <div className="font-medium text-[#1A1916]">Tax Breakdown (Included in Price)</div>
              <div className="font-mono tabular-nums">
                Taxable Value: {formatRupees(Math.max(0, subtotal - gstTotal))}
              </div>
              <div className="font-mono tabular-nums">
                CGST: {formatRupees(cgst)} · SGST: {formatRupees(sgst)}
              </div>
            </div>
            <div className="w-full sm:w-64 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#57534E]">Subtotal</span>
                <span className="font-mono tabular-nums">{formatRupees(subtotal)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-[#14532D]">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">-{formatRupees(discount)}</span>
                </div>
              )}
              {delivery > 0 && (
                <div className="flex justify-between">
                  <span className="text-[#57534E]">Delivery</span>
                  <span className="font-mono tabular-nums">{formatRupees(delivery)}</span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-[#E5E2DC] text-sm font-semibold">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums">{formatRupees(total)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
