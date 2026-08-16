import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { enqueueOfflineOperation } from "@/lib/offlineQueue";
import { maintenancePathForCustomer } from "@/lib/customerFlow";
import { ArrowLeft, CheckCircle2, ChevronLeft, ClipboardPlus, Loader2, Phone, Search, Sparkles, UserPlus, UsersRound, Wrench } from "lucide-react";
import { FormEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

type CustomerShortcut = { id: number; externalId: string; name: string; phoneNormalized: string };

function showDate(value: Date | string | null) {
  return value ? new Date(value).toLocaleDateString("ar-SY", { day: "numeric", month: "short" }) : null;
}

export default function CustomersPage() {
  const [location, setLocation] = useLocation();
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [outcome, setOutcome] = useState<{ type: "created" | "duplicate" | "queued"; customer?: CustomerShortcut } | null>(null);
  const searchInput = useMemo(() => ({ query }), [query]);
  const discovery = trpc.business.customers.discover.useQuery(searchInput);
  const utils = trpc.useUtils();
  const selectForMaintenance = new URLSearchParams(location.split("?")[1] ?? "").get("continue") === "maintenance";

  const openCustomer = (customer: CustomerShortcut) => setLocation(`/customers/${customer.externalId}`);
  const startMaintenance = (customer: CustomerShortcut) => setLocation(maintenancePathForCustomer(customer.id));
  const resetOutcome = () => setOutcome(null);
  const createCustomer = trpc.business.customers.create.useMutation({
    onSuccess(result) {
      const raw = result.duplicate ?? result.customer;
      if (!raw) return;
      const customer = { id: raw.id, externalId: raw.externalId, name: raw.name, phoneNormalized: raw.phoneNormalized };
      setOutcome({ type: result.duplicate ? "duplicate" : "created", customer });
      if (result.duplicate) {
        setQuery(phone);
        toast.warning("الرقم مسجل بالفعل؛ افتح الملف أو ابدأ الصيانة من السجل القائم.");
      } else {
        setName("");
        setPhone("");
        toast.success("تم حفظ الزبون. اختر الخطوة التالية.");
      }
      utils.business.customers.discover.invalidate();
      utils.business.customers.recent.invalidate();
    },
    onError(error) { toast.error(error.message); },
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    resetOutcome();
    if (!navigator.onLine) {
      await enqueueOfflineOperation("customer.create", { name, phone });
      setName("");
      setPhone("");
      setOutcome({ type: "queued" });
      toast.success("حُفظت العملية على هذا الجهاز وستُرسل تلقائياً عند عودة الاتصال.");
      return;
    }
    createCustomer.mutate({ name, phone });
  }

  const resultTitle = query.trim() ? "نتائج مطابقة" : "آخر الزبائن المضافين";
  return (
    <div className="space-y-6" dir="rtl">
      <section className="overflow-hidden rounded-3xl bg-gradient-to-l from-sky-800 via-cyan-800 to-teal-700 p-6 text-white shadow-sm">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl"><p className="flex items-center gap-2 text-sm font-medium text-cyan-100"><Sparkles className="h-4 w-4" />مسار زبون ذكي</p><h1 className="mt-2 text-2xl font-extrabold tracking-tight">{selectForMaintenance ? "اختر الزبون لبدء صيانة جديدة" : "ابحث أولاً، ثم أضف فقط عند الحاجة"}</h1><p className="mt-2 text-sm leading-6 text-cyan-50">الاسم ورقم الهاتف فقط مطلوبان. بعد الحفظ تختار: فتح الملف، إضافة جهاز، أو بدء مسودة صيانة؛ أما التفاصيل الأخرى فتُترك لوقتها.</p></div>
          <div className="flex flex-wrap gap-2 text-xs font-medium"><span className="rounded-full bg-white/15 px-3 py-2">🔎 فحص تكرار الرقم</span><span className="rounded-full bg-white/15 px-3 py-2">📱 حفظ دون اتصال</span><span className="rounded-full bg-white/15 px-3 py-2">🔧 صيانة مباشرة</span></div>
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
        <Card className="metric-card overflow-hidden"><CardHeader className="border-b bg-sky-50/60"><CardTitle className="flex items-center gap-2"><Search className="h-5 w-5 text-sky-700" />1. ابحث قبل الإضافة</CardTitle><CardDescription>بطاقة الزبون تعرض الهاتف والسياق العملي، لذلك لا تحتاج إلى تذكر معرّف داخلي.</CardDescription></CardHeader><CardContent className="space-y-4 p-4 sm:p-5"><div className="relative"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="h-11 pr-10" placeholder="اكتب الاسم أو رقم الهاتف للبحث الفوري" value={query} onChange={event => { setQuery(event.target.value); resetOutcome(); }} /></div><div className="flex items-center justify-between"><p className="text-sm font-bold">{resultTitle}</p><Badge variant="secondary">{discovery.data?.length ?? 0} زبون</Badge></div>{discovery.isLoading ? <div className="flex justify-center p-10"><Loader2 className="animate-spin text-sky-700" /></div> : discovery.data?.length ? <div className="grid gap-3">{discovery.data.map(customer => { const shortcut = { id: customer.id, externalId: customer.externalId, name: customer.name, phoneNormalized: customer.phoneNormalized }; const appointment = showDate(customer.nextAppointmentAt); return <article key={customer.externalId} className="rounded-2xl border bg-card p-4 transition hover:border-sky-300 hover:shadow-sm"><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><button className="min-w-0 text-right" onClick={() => openCustomer(shortcut)}><p className="flex items-center gap-2 font-extrabold"><UsersRound className="h-4 w-4 text-sky-700" />{customer.name}</p><p className="mt-1 text-sm text-muted-foreground" dir="ltr">{customer.phoneNormalized}</p></button><div className="flex flex-wrap gap-2 text-xs"><Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-800">{customer.latestDeviceName ? `🧰 ${customer.latestDeviceName}` : "🧰 لا جهاز بعد"}</Badge><Badge variant="outline" className={appointment ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-muted bg-muted/50 text-muted-foreground"}>{appointment ? `📅 ${appointment}${customer.nextAppointmentType ? ` · ${customer.nextAppointmentType}` : ""}` : "📅 لا موعد قادم"}</Badge></div></div><div className="mt-4 flex flex-wrap gap-2 border-t pt-3"><Button size="sm" variant="outline" onClick={() => openCustomer(shortcut)}>فتح الملف <ChevronLeft className="mr-1 h-4 w-4" /></Button><Button size="sm" onClick={() => startMaintenance(shortcut)}><Wrench className="ml-1 h-4 w-4" />صيانة سريعة</Button></div></article>; })}</div> : <div className="rounded-2xl border border-dashed bg-muted/30 p-8 text-center"><UsersRound className="mx-auto h-8 w-8 text-muted-foreground" /><p className="mt-3 font-bold">لا توجد نتيجة مطابقة</p><p className="mt-1 text-sm text-muted-foreground">استخدم النموذج المقابل لإضافة زبون بالاسم والهاتف فقط.</p></div>}</CardContent></Card>
        <Card className="metric-card h-fit overflow-hidden"><CardHeader className="border-b bg-emerald-50/60"><CardTitle className="flex items-center gap-2"><UserPlus className="h-5 w-5 text-emerald-700" />2. إضافة زبون</CardTitle><CardDescription>لا تسأل عن الجهاز أو الموقع الآن. أضفهما لاحقاً من ملف الزبون أو اختر «تخطي» بعد الحفظ.</CardDescription></CardHeader><CardContent className="p-5"><form className="space-y-4" onSubmit={submit}><div className="space-y-2"><Label htmlFor="customer-name">اسم الزبون <span className="text-rose-600">*</span></Label><Input id="customer-name" required value={name} onChange={event => setName(event.target.value)} placeholder="مثال: أحمد محمد" autoComplete="name" /></div><div className="space-y-2"><Label htmlFor="customer-phone">رقم الهاتف <span className="text-rose-600">*</span></Label><div className="relative"><Phone className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><Input id="customer-phone" required dir="ltr" className="pr-10 text-right" value={phone} onChange={event => setPhone(event.target.value)} placeholder="09XXXXXXXX" inputMode="tel" autoComplete="tel" /></div></div><div className="rounded-xl bg-muted/60 p-3 text-xs leading-5 text-muted-foreground"><b className="text-foreground">قاعدة واضحة:</b> يفحص النظام الرقم عند الحفظ؛ إن كان موجوداً يعرض لك ملفه بدلاً من إنشاء نسخة مكررة.</div><Button className="w-full" type="submit" disabled={createCustomer.isPending}>{createCustomer.isPending ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="ml-2 h-4 w-4" />}فحص وحفظ الزبون</Button></form>{outcome ? <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">{outcome.type === "queued" ? <><p className="font-bold text-emerald-950">📱 حُفظت العملية على هذا الجهاز</p><p className="mt-1 text-sm text-emerald-900">ستظهر تفاصيل الزبون وخياراته بعد المزامنة عند عودة الإنترنت.</p></> : <><p className={outcome.type === "duplicate" ? "font-bold text-amber-950" : "font-bold text-emerald-950"}>{outcome.type === "duplicate" ? `⚠️ الرقم يخص ${outcome.customer?.name}` : `✅ تم تسجيل ${outcome.customer?.name}`}</p><p className="mt-1 text-sm text-emerald-900">{outcome.type === "duplicate" ? "لا ننشئ نسخة جديدة بالرقم نفسه. افتح السجل القائم أو تابع الصيانة منه." : "اختر الخطوة التالية، أو اترك التفاصيل لوقت لاحق."}</p><div className="mt-3 flex flex-wrap gap-2">{outcome.customer && <><Button size="sm" onClick={() => startMaintenance(outcome.customer!)}><ClipboardPlus className="ml-1 h-4 w-4" />صيانة الآن</Button><Button size="sm" variant="outline" onClick={() => openCustomer(outcome.customer!)}>فتح الملف</Button></>}<Button size="sm" variant="ghost" onClick={resetOutcome}>تخطي التفاصيل <ArrowLeft className="mr-1 h-4 w-4" /></Button></div></>}</div> : null}</CardContent></Card>
      </section>
    </div>
  );
}
