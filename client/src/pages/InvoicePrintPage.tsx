import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { ArrowRight, Loader2, MessageCircle, Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation, useRoute } from "wouter";

const sizes = ["A4", "A5", "80mm", "58mm", "custom"] as const;
type PrintSize = (typeof sizes)[number];

export default function InvoicePrintPage() {
  const [, params] = useRoute("/invoices/:externalId/print");
  const [, setLocation] = useLocation();
  const [size, setSize] = useState<PrintSize>("A5");
  const [customWidth, setCustomWidth] = useState("148");
  const [customHeight, setCustomHeight] = useState("210");
  const data = trpc.operations.finance.invoice.useQuery({ externalId: params?.externalId ?? "" }, { enabled: Boolean(params?.externalId) });
  const utils = trpc.useUtils();
  const savePrintSize = trpc.operations.finance.updateInvoicePrintSize.useMutation({ onSuccess() { utils.operations.finance.invoice.invalidate({ externalId: params?.externalId ?? "" }); }, onError: error => window.alert(error.message) });

  useEffect(() => { if (data.data) setSize(data.data.invoice.printSize as PrintSize); }, [data.data?.invoice.externalId, data.data?.invoice.printSize]);

  if (data.isLoading) return <div className="grid min-h-screen place-items-center"><Loader2 className="animate-spin" /></div>;
  if (!data.data) return <div className="p-6">تعذر تحميل الفاتورة.</div>;

  const { invoice, customer, items, identity, whatsapp } = data.data;
  const pageSize = size === "custom" ? `${Number(customWidth) || 148}mm ${Number(customHeight) || 210}mm` : size;
  const paperWidth = size === "80mm" ? "80mm" : size === "58mm" ? "58mm" : size === "A4" ? "210mm" : size === "custom" ? `${Number(customWidth) || 148}mm` : "148mm";
  const paperHeight = size === "A4" ? "297mm" : size === "A5" ? "210mm" : size === "custom" ? `${Number(customHeight) || 210}mm` : "auto";
  const message = whatsapp.invoiceTemplate.replace(/\{(invoice|name|date)\}/g, (_match, key: string) => key === "invoice" ? invoice.displayNumber : key === "name" ? customer?.name ?? "" : new Date(invoice.createdAt).toLocaleDateString("ar-SY"));
  const invoiceWhatsAppUrl = whatsapp.enabled && customer?.phone ? `https://wa.me/${customer.phone.replace(/\D/g, "")}?text=${encodeURIComponent(message)}` : null;

  return <main className="min-h-screen bg-slate-100 p-4 print:bg-white print:p-0" dir="rtl">
    <style>{`@media print { @page { size: ${pageSize}; margin: ${size.includes("mm") ? "3mm" : "12mm"}; } .invoice-paper { width: ${paperWidth}; min-height: ${paperHeight}; box-shadow: none!important; } .print-hidden { display:none!important; } }`}</style>
    <div className="print-hidden mx-auto mb-4 flex max-w-3xl flex-wrap items-center justify-between gap-3">
      <Button variant="ghost" onClick={() => setLocation("/finance")}><ArrowRight className="ml-2 h-4 w-4" />العودة</Button>
      <div className="flex flex-wrap gap-2">
        {sizes.map(item => <Button key={item} size="sm" variant={size === item ? "default" : "outline"} disabled={savePrintSize.isPending} onClick={() => { setSize(item); savePrintSize.mutate({ externalId: invoice.externalId, printSize: item }); }}>{item}</Button>)}
        {size === "custom" ? <div className="flex items-center gap-1 text-xs"><label>عرض <input className="w-16 rounded border px-1 py-1" type="number" min="40" value={customWidth} onChange={event => setCustomWidth(event.target.value)} /> مم</label><label>ارتفاع <input className="w-16 rounded border px-1 py-1" type="number" min="40" value={customHeight} onChange={event => setCustomHeight(event.target.value)} /> مم</label></div> : null}
        {invoiceWhatsAppUrl ? <a href={invoiceWhatsAppUrl} target="_blank" rel="noreferrer"><Button variant="outline"><MessageCircle className="ml-2 h-4 w-4" />واتساب بالقالب</Button></a> : null}
        <Button onClick={() => window.print()}><Printer className="ml-2 h-4 w-4" />طباعة / PDF</Button>
      </div>
    </div>
    <article className="invoice-paper mx-auto bg-white p-6 shadow-xl print:shadow-none">
      <header className="flex items-start justify-between border-b-2 border-sky-700 pb-4"><div><p className="text-sm text-sky-700">{identity.name || "محل فلاتر RO"}</p>{identity.phone && <p className="mt-1 text-xs" dir="ltr">{identity.phone}</p>}<h1 className="mt-1 text-2xl font-extrabold">فاتورة {invoice.kind === "maintenance" ? "صيانة" : "مبيعات"}</h1></div><div className="text-left text-sm"><p className="font-bold">{invoice.displayNumber}</p><p>{new Date(invoice.createdAt).toLocaleDateString("ar-SY")}</p></div></header>
      <section className="mt-5 grid gap-2 text-sm"><p><b>الزبون:</b> {customer?.name}</p><p dir="ltr"><b>الهاتف:</b> {customer?.phone}</p>{customer?.address && <p><b>العنوان:</b> {customer.address}</p>}</section>
      <table className="mt-5 w-full border-collapse text-sm"><thead><tr className="bg-sky-50 text-right"><th className="border p-2">البيان</th><th className="border p-2">الكمية</th><th className="border p-2">USD</th><th className="border p-2">ل.س</th></tr></thead><tbody>{items.map(item => <tr key={item.id}><td className="border p-2">{item.description}</td><td className="border p-2">{item.quantity}</td><td className="border p-2">{item.unitPriceUsd}</td><td className="border p-2">{item.unitPriceSyp}</td></tr>)}</tbody></table>
      <section className="mr-auto mt-5 w-full max-w-xs space-y-2 border-t pt-3 text-sm"><div className="flex justify-between"><span>الإجمالي USD</span><b>${invoice.totalUsd}</b></div><div className="flex justify-between"><span>الإجمالي ل.س</span><b>{invoice.totalSyp} ل.س</b></div><div className="flex justify-between"><span>المدفوع USD</span><b>${invoice.paidUsd}</b></div><div className="flex justify-between"><span>المدفوع ل.س</span><b>{invoice.paidSyp} ل.س</b></div></section>
      <footer className="mt-12 border-t pt-3 text-center text-xs text-muted-foreground">{identity.invoiceFooter || "هذه الفاتورة صادرة من نظام إدارة فلاتر RO. شكراً لثقتكم."}</footer>
    </article>
  </main>;
}
