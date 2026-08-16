import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { FileText, Loader2, WalletCards } from "lucide-react";
import { FormEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

export default function FinancePage() {
  const [, setLocation] = useLocation();
  const [invoiceExternalId, setInvoiceExternalId] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<"USD" | "SYP">("USD");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "transfer" | "custom">("cash");
  const [usdToSyp, setUsdToSyp] = useState("");
  const [roundingSyp, setRoundingSyp] = useState("0");
  const [rateNote, setRateNote] = useState("");
  const [convertUsd, setConvertUsd] = useState("");
  const overview = trpc.operations.finance.overview.useQuery();
  const invoices = trpc.operations.finance.invoices.useQuery();
  const exchangeRates = trpc.operations.finance.exchangeRates.useQuery();
  const selectedInvoicePayments = trpc.operations.finance.invoicePayments.useQuery({ externalId: invoiceExternalId }, { enabled: Boolean(invoiceExternalId) });
  const utils = trpc.useUtils();
  const currentRate = exchangeRates.data?.[0];
  const conversionInput = useMemo(() => ({ amountUsd: Number(convertUsd || 0), usdToSyp: Number(usdToSyp || currentRate?.usdToSyp || 0), roundingSyp: Number(roundingSyp || currentRate?.roundingSyp || 0) }), [convertUsd, usdToSyp, roundingSyp, currentRate?.usdToSyp, currentRate?.roundingSyp]);
  const conversion = trpc.operations.finance.convertUsdToSyp.useQuery(conversionInput, { enabled: conversionInput.amountUsd >= 0 && conversionInput.usdToSyp > 0 });
  const recordExchangeRate = trpc.operations.finance.recordExchangeRate.useMutation({ onSuccess() { toast.success("تم حفظ سعر الصرف وسجلّه التاريخي."); setRateNote(""); utils.operations.finance.exchangeRates.invalidate(); }, onError(error) { toast.error(error.message); } });
  const payment = trpc.operations.finance.payment.useMutation({
    onSuccess() {
      toast.success("تم تسجيل الدفعة وحركة الصندوق");
      setInvoiceExternalId("");
      setAmount("");
      setPaymentMethod("cash");
      utils.operations.finance.invalidate();
      utils.business.dashboard.summary.invalidate();
    },
    onError(error) {
      toast.error(error.message);
    },
  });
  const reversePayment = trpc.operations.finance.reversePayment.useMutation({ onSuccess() { toast.success("تم عكس الدفعة وتسجيل حركة الصندوق المعاكسة."); utils.operations.finance.invalidate(); utils.business.dashboard.summary.invalidate(); }, onError(error) { toast.error(error.message); } });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!invoiceExternalId) {
      toast.error("اختر الفاتورة أولاً.");
      return;
    }
    payment.mutate({ invoiceExternalId, currency, amount: Number(amount), method: paymentMethod, exchangeRate: currentRate ? Number(currentRate.usdToSyp) : undefined });
  };
  const balance = overview.data;
  const approvedInvoices =
    invoices.data?.filter(invoice => invoice.status === "approved") ?? [];
  return (
    <div className="space-y-6" dir="rtl">
      <section>
        <p className="text-sm text-sky-700">عملات منفصلة</p>
        <h1 className="text-2xl font-extrabold">المبيعات والحسابات</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          اختر الفاتورة من القائمة ثم عملة الدفعة والمبلغ. لا يجمع النظام
          الدولار والليرة أو يحول بينهما.
        </p>
      </section>
      <section className="grid gap-4 md:grid-cols-3">
        {[
          ["مبيعات اليوم", balance?.sales],
          ["ديون قائمة", balance?.debt],
          ["الصندوق", balance?.cash],
        ].map(([label, value]) => (
          <Card className="metric-card" key={String(label)}>
            <CardContent className="p-5">
              <p className="text-sm text-muted-foreground">{String(label)}</p>
              <p className="mt-2 text-xl font-extrabold">
                ${(value as { usd?: string } | undefined)?.usd ?? "0"}
              </p>
              <p className="text-sm text-muted-foreground">
                {(value as { syp?: string } | undefined)?.syp ?? "0"} ل.س
              </p>
            </CardContent>
          </Card>
        ))}
      </section>
      <Card className="metric-card"><CardHeader><CardTitle>التدفق النقدي التشغيلي</CardTitle><CardDescription>مقبوضات ومدفوعات وصافي حركة الصندوق حسب كل عملة. لا يمثل هذا صافي ربح محاسبي نهائي قبل تسجيل كل تكاليف البنود.</CardDescription></CardHeader><CardContent className="grid gap-3 md:grid-cols-3">{[["المقبوضات", balance?.cashFlow?.received], ["المدفوعات", balance?.cashFlow?.paid], ["الصافي التشغيلي", balance?.cashFlow?.net]].map(([label, value]) => <div className="rounded-xl border p-4" key={String(label)}><p className="text-sm text-muted-foreground">{String(label)}</p><p className="mt-1 font-extrabold">${(value as { usd?: string } | undefined)?.usd ?? "0"}</p><p className="text-sm">{(value as { syp?: string } | undefined)?.syp ?? "0"} ل.س</p></div>)}</CardContent></Card>
      <Card className="metric-card"><CardHeader><CardTitle>الربحية التشغيلية المسجلة</CardTitle><CardDescription>إيراد الفواتير المعتمدة ناقص تكلفة قطعها الملتقطة وقت الاعتماد والمصروفات المسجلة. لا يشمل تكاليف غير مسجلة أو ضرائب أو بنوداً خارج النظام.</CardDescription></CardHeader><CardContent className="grid gap-3 md:grid-cols-3">{[["الإيراد المعتمد", balance?.profitability?.revenue], ["هامش الربح بعد تكلفة القطع", balance?.profitability?.gross], ["الصافي بعد المصروفات", balance?.profitability?.net]].map(([label, value]) => <div className="rounded-xl border p-4" key={String(label)}><p className="text-sm text-muted-foreground">{String(label)}</p><p className="mt-1 font-extrabold">${(value as { usd?: string | number } | undefined)?.usd ?? "0"}</p><p className="text-sm">{(value as { syp?: string | number } | undefined)?.syp ?? "0"} ل.س</p></div>)}</CardContent></Card>
      <section className="grid gap-5 xl:grid-cols-[1fr_1fr]">
        <Card className="metric-card"><CardHeader><CardTitle>سعر الصرف والتقريب</CardTitle><CardDescription>هذا السجل مرجعي للتحويل فقط؛ لا يدمج إجماليات USD وSYP ولا يعيد كتابة الفواتير السابقة.</CardDescription></CardHeader><CardContent><form className="grid gap-3 sm:grid-cols-2" onSubmit={event => { event.preventDefault(); recordExchangeRate.mutate({ usdToSyp: Number(usdToSyp), roundingSyp: Number(roundingSyp || 0), note: rateNote || undefined }); }}><div className="space-y-1"><Label>1 USD = ل.س</Label><Input required type="number" min="1" value={usdToSyp} onChange={event => setUsdToSyp(event.target.value)} placeholder={currentRate ? String(currentRate.usdToSyp) : "مثال: 15000"} /></div><div className="space-y-1"><Label>تقريب الليرة</Label><Input type="number" min="0" value={roundingSyp} onChange={event => setRoundingSyp(event.target.value)} placeholder="0 أو 500" /></div><Input className="sm:col-span-2" value={rateNote} onChange={event => setRateNote(event.target.value)} placeholder="ملاحظة اختيارية عن مصدر السعر" /><Button className="sm:col-span-2" type="submit" disabled={recordExchangeRate.isPending}>{recordExchangeRate.isPending ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}حفظ سعر الصرف</Button></form></CardContent></Card>
        <Card className="metric-card"><CardHeader><CardTitle>محوّل مرجعي</CardTitle><CardDescription>يعرض المقابل بالليرة بالسعر الحالي والتقريب المحدد، ولا يغير الرصيد أو الفاتورة.</CardDescription></CardHeader><CardContent className="space-y-3"><div className="grid grid-cols-2 gap-2"><div className="space-y-1"><Label>المبلغ USD</Label><Input type="number" min="0" step="0.01" value={convertUsd} onChange={event => setConvertUsd(event.target.value)} placeholder="مثال: 25" /></div><div className="rounded-xl bg-sky-50 p-3 text-center"><p className="text-xs text-muted-foreground">المقابل التقريبي</p><p className="mt-1 text-lg font-extrabold text-sky-900">{conversion.data?.amountSyp?.toLocaleString("ar-SY") ?? "–"} ل.س</p></div></div><div className="rounded-xl border p-3 text-xs text-muted-foreground">السعر المرجعي: {currentRate ? `${currentRate.usdToSyp} ل.س / USD` : "لم يُسجل سعر بعد"} · التقريب: {currentRate?.roundingSyp ?? 0} ل.س</div>{exchangeRates.data?.length ? <div className="max-h-24 divide-y overflow-auto text-xs">{exchangeRates.data.slice(0, 5).map(rate => <div key={rate.externalId} className="flex justify-between py-2"><span>{rate.usdToSyp} ل.س</span><span>{new Date(rate.createdAt).toLocaleDateString("ar-SY")}</span></div>)}</div> : null}</CardContent></Card>
      </section>
      <div className="grid gap-5 xl:grid-cols-[.8fr_1.2fr]">
        <Card className="metric-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <WalletCards className="h-5 w-5 text-emerald-700" />
              دفعة لفاتورة
            </CardTitle>
            <CardDescription>
              لا تحتاج إلى معرّف داخلي: اختر رقم الفاتورة الظاهر ثم اختر العملة
              وسجّل المبلغ.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={submit}>
              <div className="space-y-2">
                <Label>الفاتورة المعتمدة</Label>
                <select
                  required
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  value={invoiceExternalId}
                  onChange={event => setInvoiceExternalId(event.target.value)}
                >
                  <option value="">اختر فاتورة…</option>
                  {approvedInvoices.map(invoice => (
                    <option key={invoice.externalId} value={invoice.externalId}>
                      {invoice.displayNumber} — ${invoice.totalUsd} ·{" "}
                      {invoice.totalSyp} ل.س
                    </option>
                  ))}
                </select>
                {!approvedInvoices.length && !invoices.isLoading ? (
                  <p className="text-xs text-muted-foreground">
                    لا توجد فواتير معتمدة حالياً. ستظهر هنا بعد اعتماد صيانة أو
                    عملية بيع.
                  </p>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={currency === "USD" ? "default" : "outline"}
                  onClick={() => setCurrency("USD")}
                >
                  💵 دولار
                </Button>
                <Button
                  type="button"
                  variant={currency === "SYP" ? "default" : "outline"}
                  onClick={() => setCurrency("SYP")}
                >
                  🇸🇾 ليرة سورية
                </Button>
              </div>
              <div className="space-y-2"><Label>طريقة الدفعة</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value as "cash" | "transfer" | "custom")}><option value="cash">نقد</option><option value="transfer">تحويل</option><option value="custom">طريقة مخصصة</option></select></div>
              <div className="space-y-2">
                <Label>المبلغ</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={amount}
                  onChange={event => setAmount(event.target.value)}
                  placeholder={currency === "USD" ? "مثال: 25" : "مثال: 150000"}
                />
              </div>
              <Button
                className="w-full"
                type="submit"
                disabled={payment.isPending || !approvedInvoices.length}
              >
                {payment.isPending ? (
                  <Loader2 className="ml-2 h-4 w-4 animate-spin" />
                ) : null}
                تسجيل الدفعة
              </Button>
              {invoiceExternalId ? <div className="space-y-2 rounded-xl border bg-muted/20 p-3"><p className="text-xs font-semibold">دفعات الفاتورة المختارة</p>{selectedInvoicePayments.isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : selectedInvoicePayments.data?.length ? selectedInvoicePayments.data.map(record => <div className="flex items-center justify-between gap-2 text-xs" key={record.externalId}><span>{record.amount} {record.currency === "USD" ? "USD" : "ل.س"} · {record.method === "cash" ? "نقد" : record.method === "transfer" ? "تحويل" : "مخصصة"} · {record.status === "approved" ? "معتمدة" : "معكوسة"}</span>{record.status === "approved" ? <Button type="button" size="sm" variant="outline" disabled={reversePayment.isPending} onClick={() => { const reason = window.prompt("سبب عكس الدفعة (لن تُحذف الدفعة الأصلية):"); if (!reason?.trim()) return; if (!window.confirm("هل تؤكد عكس هذه الدفعة؟ سيُصحح رصيد الفاتورة وحركة الصندوق.")) return; reversePayment.mutate({ paymentExternalId: record.externalId, reason }); }}>عكس الدفعة</Button> : null}</div>) : <p className="text-xs text-muted-foreground">لا توجد دفعات مسجلة لهذه الفاتورة.</p>}</div> : null}
            </form>
          </CardContent>
        </Card>
        <Card className="metric-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-sky-700" />
              الفواتير
            </CardTitle>
            <CardDescription>
              اضغط أي فاتورة لفتح نسخة الطباعة. الفاتورة المعتمدة لا تحذف؛ أي
              تعديل محاسبي يجب أن يكون موثقاً.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {invoices.isLoading ? (
              <div className="flex justify-center p-8">
                <Loader2 className="animate-spin" />
              </div>
            ) : (
              <div className="divide-y rounded-xl border">
                {invoices.data?.length ? (
                  invoices.data.map(invoice => (
                    <button
                      className="flex w-full items-center justify-between p-3 text-right hover:bg-sky-50"
                      key={invoice.externalId}
                      onClick={() =>
                        setLocation(`/invoices/${invoice.externalId}/print`)
                      }
                    >
                      <div>
                        <p className="font-bold">{invoice.displayNumber}</p>
                        <p className="text-xs text-muted-foreground">
                          ${invoice.totalUsd} · {invoice.totalSyp} ل.س
                        </p>
                      </div>
                      <span className="rounded-full bg-muted px-3 py-1 text-xs">
                        {invoice.status === "approved" ? "معتمدة" : "مسودة"}
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="p-6 text-center text-sm text-muted-foreground">
                    ستظهر الفواتير بعد اعتماد صيانة أو عملية بيع.
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
