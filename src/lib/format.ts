import type { Order } from '../types.ts';

export function formatRupees(paise: number): string {
  const amount = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatWhatsAppDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits || '919363289822';
}

export function buildWhatsAppOrderUrl(whatsappNumber: string, order: Order): string {
  const phone = formatWhatsAppDigits(whatsappNumber);
  const lines = [
    `Hello Saara Super Mart!`,
    `Order Reference: ${order.orderNumber}`,
    `Customer: ${order.customerName} (${order.customerPhone})`,
    `Fulfillment: ${order.deliveryType === 'pickup' ? 'Store Pickup' : 'Home Delivery'}`,
    order.deliveryType === 'delivery' ? `Address: ${order.deliveryAddress}` : '',
    ``,
    `Items:`,
    ...order.items.map(
      (i) => `- ${i.productName} (${i.unit}) x ${i.qty} = ${formatRupees(i.lineTotalPaise)}`,
    ),
    ``,
    `Total Payable: ${formatRupees(order.totalPaise)}`,
    `Payment: ${order.paymentMethod.toUpperCase()}`,
  ].filter(Boolean);

  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildWhatsAppSupportUrl(whatsappNumber: string, message: string): string {
  const phone = formatWhatsAppDigits(whatsappNumber);
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const content = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function parseCsvText(text: string): Array<Record<string, string>> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const headers = splitLine(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cols = splitLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    return obj;
  });
}
