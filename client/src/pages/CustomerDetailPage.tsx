import PhotoUploader from "@/components/PhotoUploader";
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
import PrivatePhotoGallery from "@/components/PrivatePhotoGallery";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Boxes,
  CheckCircle2,
  Crosshair,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Save,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import { FormEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocation, useRoute } from "wouter";

type Stage = {
  externalId: string;
  deviceId: number;
  stageNumber: number | null;
  displayName: string;
  replacementMonths: number | null;
  installedAt: Date | null;
  remainingDays?: number | null;
  status?: string;
};

const statusMeta = {
  OPTIMAL: {
    label: "بحالة جيدة",
    className: "bg-emerald-100 text-emerald-800",
    icon: CheckCircle2,
  },
  ATTENTION_NEEDED: {
    label: "تحتاج متابعة",
    className: "bg-amber-100 text-amber-800",
    icon: Timer,
  },
  CRITICAL: {
    label: "تحتاج صيانة عاجلة",
    className: "bg-rose-100 text-rose-800",
    icon: AlertTriangle,
  },
};

const escapeHtml = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>'"]/g,
    char =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[
        char
      ] ?? char
  );
const whatsAppLink = (
  phone: string,
  template: string,
  variables: Record<string, string>
) =>
  `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(template.replace(/\{(name|date|invoice)\}/g, (_match, key: string) => variables[key] ?? `{${key}}`))}`;

type DeviceEditDraft = { externalId: string; displayName: string; kind: "home" | "industrial" | "unspecified"; locationId: string; brand: string; model: string; capacityGpd: string; serialNumber: string; installedAt: string; warrantyUntil: string; tdsBefore: string; tdsAfter: string };
const dateInputValue = (value: Date | string | null | undefined) => value ? new Date(value).toISOString().slice(0, 10) : "";

export default function CustomerDetailPage() {
  const [, params] = useRoute("/customers/:externalId");
  const [, setLocation] = useLocation();
  const externalId = params?.externalId ?? "";
  const detail = trpc.business.customers.get.useQuery(
    { externalId },
    { enabled: Boolean(externalId) }
  );
  const utils = trpc.useUtils();
  const [deviceName, setDeviceName] = useState("");
  const [deviceKind, setDeviceKind] = useState<"home" | "industrial">("home");
  const [stagesCount, setStagesCount] = useState(7);
  const [deviceMeta, setDeviceMeta] = useState({ brand: "", model: "", capacityGpd: "", serialNumber: "", locationId: "", installedAt: "", warrantyUntil: "", tdsBefore: "", tdsAfter: "" });
  const [deviceEdit, setDeviceEdit] = useState<DeviceEditDraft | null>(null);
  const [locationName, setLocationName] = useState("");
  const [address, setAddress] = useState("");
  const deviceMutation = trpc.business.devices.create.useMutation({
    onSuccess() {
      toast.success("تمت إضافة الجهاز وإنشاء رمز QR خاص به.");
      setDeviceName("");
      setDeviceMeta({ brand: "", model: "", capacityGpd: "", serialNumber: "", locationId: "", installedAt: "", warrantyUntil: "", tdsBefore: "", tdsAfter: "" });
      utils.business.customers.get.invalidate({ externalId });
    },
    onError: error => toast.error(error.message),
  });
  const locationMutation = trpc.business.locations.create.useMutation({
    onSuccess() {
      toast.success("تم حفظ الموقع.");
      setLocationName("");
      setAddress("");
      utils.business.customers.get.invalidate({ externalId });
    },
    onError: error => toast.error(error.message),
  });
  const archiveMutation = trpc.business.customers.archive.useMutation({
    onSuccess() {
      toast.success("تمت أرشفة الزبون مع الاحتفاظ بالسجل التاريخي.");
      setLocation("/customers");
    },
    onError: error => toast.error(error.message),
  });
  const updateCustomerMutation = trpc.business.customers.update.useMutation({
    onSuccess() {
      toast.success("تم تحديث بيانات الزبون.");
      utils.business.customers.get.invalidate({ externalId });
    },
    onError: error => toast.error(error.message),
  });
  const updateDeviceMutation = trpc.business.devices.update.useMutation({ onSuccess() { toast.success("تم تحديث بيانات الجهاز."); setDeviceEdit(null); utils.business.customers.get.invalidate({ externalId }); }, onError: error => toast.error(error.message) });
  const addDevice = (event: FormEvent) => {
    event.preventDefault();
    if (!detail.data) return;
    const numberOrUndefined = (value: string) => value === "" ? undefined : Number(value);
    const dateOrUndefined = (value: string) => value ? new Date(`${value}T00:00:00`) : undefined;
    deviceMutation.mutate({
      customerId: detail.data.customer.id,
      displayName: deviceName || undefined,
      kind: deviceKind,
      stagesCount: deviceKind === "home" ? stagesCount : undefined,
      brand: deviceMeta.brand || undefined,
      model: deviceMeta.model || undefined,
      capacityGpd: numberOrUndefined(deviceMeta.capacityGpd),
      serialNumber: deviceMeta.serialNumber || undefined,
      locationId: numberOrUndefined(deviceMeta.locationId),
      installedAt: dateOrUndefined(deviceMeta.installedAt),
      warrantyUntil: dateOrUndefined(deviceMeta.warrantyUntil),
      tdsBefore: numberOrUndefined(deviceMeta.tdsBefore),
      tdsAfter: numberOrUndefined(deviceMeta.tdsAfter),
    });
  };
  const addLocation = (event: FormEvent) => {
    event.preventDefault();
    if (detail.data)
      locationMutation.mutate({
        customerId: detail.data.customer.id,
        label: locationName || undefined,
        addressDescription: address || undefined,
      });
  };
  const saveDeviceEdit = (event: FormEvent) => {
    event.preventDefault(); if (!deviceEdit) return;
    const numberOrNull = (value: string) => value === "" ? null : Number(value);
    const dateOrNull = (value: string) => value ? new Date(`${value}T00:00:00`) : null;
    updateDeviceMutation.mutate({ externalId: deviceEdit.externalId, displayName: deviceEdit.displayName, kind: deviceEdit.kind, locationId: numberOrNull(deviceEdit.locationId), brand: deviceEdit.brand || null, model: deviceEdit.model || null, capacityGpd: numberOrNull(deviceEdit.capacityGpd), serialNumber: deviceEdit.serialNumber || null, installedAt: dateOrNull(deviceEdit.installedAt), warrantyUntil: dateOrNull(deviceEdit.warrantyUntil), tdsBefore: numberOrNull(deviceEdit.tdsBefore), tdsAfter: numberOrNull(deviceEdit.tdsAfter) });
  };
  const captureLocation = () => {
    if (!detail.data || !navigator.geolocation) {
      toast.error("لا يدعم هذا الجهاز التقاط الموقع.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      position =>
        locationMutation.mutate({
          customerId: detail.data.customer.id,
          label: locationName || "موقع من الهاتف",
          addressDescription: address || undefined,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          source: "device",
          supersedeSameLabel: true,
        }),
      () => toast.error("تعذر الحصول على الموقع. تحقق من إذن الموقع."),
      { enableHighAccuracy: true, timeout: 12_000 }
    );
  };
  if (detail.isLoading)
    return (
      <div className="grid min-h-60 place-items-center">
        <Loader2 className="animate-spin text-sky-700" />
      </div>
    );
  if (!detail.data)
    return (
      <div className="rounded-xl border p-6 text-sm">
        تعذر تحميل ملف الزبون.
      </div>
    );
  const {
    customer,
    devices,
    locations,
    health,
    componentHistory,
    businessIdentity,
    whatsapp,
  } = detail.data;
  const healthByDevice = new Map(health.map(item => [item.deviceId, item]));
  const historyByDevice = new Map<number, Stage[]>();
  componentHistory.forEach(component =>
    historyByDevice.set(component.deviceId, [
      ...(historyByDevice.get(component.deviceId) ?? []),
      component as Stage,
    ])
  );

  const printReport = (device: (typeof devices)[number]) => {
    const report = healthByDevice.get(device.id);
    const history = historyByDevice.get(device.id) ?? [];
    const popup = window.open("", "_blank", "noopener,noreferrer");
    if (!popup) {
      toast.error("اسمح بالنوافذ المنبثقة لطباعة التقرير.");
      return;
    }
    const stageRows =
      report?.stages
        .map(
          stage =>
            `<tr><td>${escapeHtml(stage.stageNumber ?? "–")}</td><td>${escapeHtml(stage.displayName)}</td><td>${stage.remainingDays === null ? "غير محدد" : stage.remainingDays <= 0 ? "منتهية" : `${escapeHtml(stage.remainingDays)} يوم`}</td></tr>`
        )
        .join("") || "<tr><td colspan='3'>لا توجد مراحل نشطة مسجلة</td></tr>";
    const historyRows = history
      .map(
        stage =>
          `<tr><td>${escapeHtml(stage.stageNumber ?? "–")}</td><td>${escapeHtml(stage.displayName)}</td><td>${stage.status === "replaced" ? "مستبدلة" : "مزالة"}</td></tr>`
      )
      .join("");
    const nextService = report?.nextServiceAt
      ? new Date(report.nextServiceAt).toLocaleDateString("ar-SY")
      : "لا يوجد موعد محدد";
    const shopName = escapeHtml(businessIdentity.name || "محل فلاتر RO");
    const shopContact = [businessIdentity.phone, businessIdentity.address]
      .filter(Boolean)
      .map(escapeHtml)
      .join(" — ");
    const rawLogo = businessIdentity.logoKey;
    const logoUrl = rawLogo
      ? escapeHtml(
          rawLogo.startsWith("/") ? rawLogo : `/storage/${rawLogo}`
        )
      : "";
    popup.document.write(
      `<html dir='rtl'><head><title>تقرير فحص ${escapeHtml(device.displayName)}</title><style>body{font-family:Arial;padding:32px;color:#0f172a}.head{display:flex;align-items:center;gap:16px}.logo{width:64px;height:64px;object-fit:contain;border:1px solid #e2e8f0;border-radius:10px;padding:4px}h1{color:#075985;margin-bottom:4px}h2{margin-top:28px;font-size:18px}table{width:100%;border-collapse:collapse;margin-top:14px}td,th{border:1px solid #cbd5e1;padding:10px;text-align:right}.summary{background:#f0f9ff;padding:16px;border-radius:10px}.signatures{display:grid;grid-template-columns:1fr 1fr;gap:48px;margin-top:56px}.line{border-top:1px solid #334155;padding-top:8px;text-align:center}@media print{body{padding:20px}}</style></head><body><div class='head'>${logoUrl ? `<img class='logo' src='${logoUrl}' alt='شعار المحل'>` : ""}<div><h1>${shopName}</h1><p>تقرير فحص وصيانة جهاز RO${shopContact ? ` — ${shopContact}` : ""}</p></div></div><p>الزبون: <b>${escapeHtml(customer.name)}</b> — الهاتف: ${escapeHtml(customer.phoneNormalized)}</p><div class='summary'><p>الجهاز: <b>${escapeHtml(device.displayName)}</b> — الرمز: ${escapeHtml(device.qrCode)}</p><p>TDS الداخل: ${escapeHtml(device.tdsBefore ?? "غير مسجل")} | TDS الخارج: ${escapeHtml(device.tdsAfter ?? "غير مسجل")} | كفاءة الممبرين: ${report?.rejectionRate === null || report?.rejectionRate === undefined ? "تحتاج قراءات" : `${escapeHtml(report.rejectionRate)}%`}</p><p><b>تشخيص الأداء:</b> ${escapeHtml(report?.diagnosis.title ?? "تحتاج قراءات")} — ${escapeHtml(report?.diagnosis.detail ?? "")}</p><p>الحالة: ${report ? statusMeta[report.status].label : "غير مقيمة"}</p><p>موعد المتابعة أو الاستبدال القادم: <b>${nextService}</b></p></div><h2>المراحل النشطة</h2><table><thead><tr><th>المرحلة</th><th>المكوّن</th><th>الحالة/الموعد</th></tr></thead><tbody>${stageRows}</tbody></table>${historyRows ? `<h2>سجل المراحل السابقة</h2><table><thead><tr><th>المرحلة</th><th>المكوّن</th><th>الحالة</th></tr></thead><tbody>${historyRows}</tbody></table>` : ""}<div class='signatures'><div class='line'>توقيع الفني</div><div class='line'>توقيع الزبون أو المستلم</div></div><p style='margin-top:24px'>تاريخ إصدار التقرير: ${new Date().toLocaleString("ar-SY")}</p><script>window.onload=()=>window.print()</script></body></html>`
    );
    popup.document.close();
  };

  return (
    <div className="space-y-6" dir="rtl">
      <Button variant="ghost" onClick={() => setLocation("/customers")}>
        <ArrowRight className="ml-2 h-4 w-4" />
        العودة إلى الزبائن
      </Button>
      <section className="rounded-3xl bg-gradient-to-l from-sky-800 to-cyan-700 p-6 text-white">
        <p className="text-sm text-sky-100">ملف الزبون</p>
        <h1 className="mt-1 text-2xl font-extrabold">{customer.name}</h1>
        <p className="mt-2 text-sm" dir="ltr">
          {customer.phoneNormalized}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <PhotoUploader
            entityType="customer"
            entityExternalId={customer.externalId}
          />
          {whatsapp.enabled ? (
            <a
              href={whatsAppLink(
                customer.phoneNormalized,
                whatsapp.reminderTemplate,
                { name: customer.name, date: "قريباً", invoice: "" }
              )}
              target="_blank"
              rel="noreferrer"
            >
              <Button
                type="button"
                variant="outline"
                className="border-white/40 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              >
                <MessageCircle className="ml-2 h-4 w-4" />
                واتساب بالقالب
              </Button>
            </a>
          ) : null}
          <Button
            type="button"
            variant="outline"
            className="border-rose-200 bg-rose-500/10 text-white hover:bg-rose-500/20 hover:text-white"
            disabled={archiveMutation.isPending}
            onClick={() => {
              if (
                window.confirm(
                  `أرشفة الزبون «${customer.name}»؟ ستبقى الصيانة والفواتير والسجل محفوظة، لكن لن يظهر في البحث النشط أو بوابة الزبون.`
                )
              )
                archiveMutation.mutate({ externalId: customer.externalId });
            }}
          >
            <Trash2 className="ml-2 h-4 w-4" />
            أرشفة الزبون
          </Button>
        </div>
        <details className="mt-3 rounded-xl border border-white/30 bg-white/10 p-3">
          <summary className="cursor-pointer text-sm font-semibold">
            <Pencil className="ml-1 inline h-4 w-4" />
            تحرير الاسم والهاتف
          </summary>
          <form
            className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
            onSubmit={event => {
              event.preventDefault();
              const values = new FormData(event.currentTarget);
              updateCustomerMutation.mutate({
                externalId: customer.externalId,
                name: String(values.get("name") ?? ""),
                phone: String(values.get("phone") ?? ""),
              });
            }}
          >
            <Input
              name="name"
              required
              defaultValue={customer.name}
              className="border-white/30 bg-white text-slate-900"
            />
            <Input
              name="phone"
              required
              dir="ltr"
              defaultValue={customer.phoneNormalized}
              className="border-white/30 bg-white text-slate-900"
            />
            <Button
              type="submit"
              disabled={updateCustomerMutation.isPending}
              variant="secondary"
            >
              <Save className="ml-1 h-4 w-4" />
              حفظ
            </Button>
          </form>
        </details>
        <div className="mt-3">
          <PrivatePhotoGallery
            entityType="customer"
            entityExternalId={customer.externalId}
          />
        </div>
      </section>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="metric-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Boxes className="h-5 w-5 text-sky-700" />
              الأجهزة وصحة RO
            </CardTitle>
            <CardDescription>
              تُنشأ المراحل الافتراضية للأجهزة المنزلية؛ ويمكن إضافة أو تعديل أو
              إزالة أو ترتيب المراحل النشطة يدوياً.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]"
              onSubmit={addDevice}
            >
              <Input
                value={deviceName}
                onChange={event => setDeviceName(event.target.value)}
                placeholder="اسم الجهاز (اختياري)"
              />
              <select
                aria-label="نوع الجهاز"
                className="h-10 rounded-md border bg-background px-3 text-sm"
                value={deviceKind}
                onChange={event =>
                  setDeviceKind(event.target.value as "home" | "industrial")
                }
              >
                <option value="home">منزلي</option>
                <option value="industrial">صناعي</option>
              </select>
              {deviceKind === "home" ? (
                <select
                  aria-label="عدد مراحل الجهاز"
                  className="h-10 rounded-md border bg-background px-3 text-sm"
                  value={stagesCount}
                  onChange={event => setStagesCount(Number(event.target.value))}
                >
                  {[3, 4, 5, 6, 7].map(value => (
                    <option key={value} value={value}>
                      {value} مراحل
                    </option>
                  ))}
                </select>
              ) : (
                <span />
              )}
              <Button type="submit" disabled={deviceMutation.isPending}>
                <Plus className="h-4 w-4" />
              </Button>
              <details className="rounded-xl border bg-muted/20 p-3 sm:col-span-4">
                <summary className="cursor-pointer text-sm font-semibold">بيانات الجهاز الاختيارية: الموقع والضمان وقراءات TDS</summary>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <Input value={deviceMeta.brand} onChange={event => setDeviceMeta(current => ({ ...current, brand: event.target.value }))} placeholder="الماركة (اختياري)" />
                  <Input value={deviceMeta.model} onChange={event => setDeviceMeta(current => ({ ...current, model: event.target.value }))} placeholder="الموديل (اختياري)" />
                  <Input value={deviceMeta.serialNumber} onChange={event => setDeviceMeta(current => ({ ...current, serialNumber: event.target.value }))} placeholder="الرقم التسلسلي (اختياري)" />
                  <Input type="number" min="1" value={deviceMeta.capacityGpd} onChange={event => setDeviceMeta(current => ({ ...current, capacityGpd: event.target.value }))} placeholder="السعة GPD (اختياري)" />
                  <select aria-label="موقع الجهاز" className="h-10 rounded-md border bg-background px-3 text-sm" value={deviceMeta.locationId} onChange={event => setDeviceMeta(current => ({ ...current, locationId: event.target.value }))}>
                    <option value="">لا تربط بموقع الآن</option>
                    {locations.filter(location => location.isCurrent).map(location => <option key={location.id} value={location.id}>{location.label}</option>)}
                  </select>
                  <Input type="date" aria-label="تاريخ تركيب الجهاز" value={deviceMeta.installedAt} onChange={event => setDeviceMeta(current => ({ ...current, installedAt: event.target.value }))} />
                  <Input type="date" aria-label="نهاية الضمان" value={deviceMeta.warrantyUntil} onChange={event => setDeviceMeta(current => ({ ...current, warrantyUntil: event.target.value }))} />
                  <div className="grid grid-cols-2 gap-2"><Input type="number" min="0" value={deviceMeta.tdsBefore} onChange={event => setDeviceMeta(current => ({ ...current, tdsBefore: event.target.value }))} placeholder="TDS الداخل" /><Input type="number" min="0" value={deviceMeta.tdsAfter} onChange={event => setDeviceMeta(current => ({ ...current, tdsAfter: event.target.value }))} placeholder="TDS الخارج" /></div>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">كل هذه الحقول اختيارية؛ اختر «إضافة» متى اكتفيت بما لديك.</p>
              </details>
            </form>
            <div className="space-y-3">
              {devices.length ? (
                devices.map(device => {
                  const report = healthByDevice.get(device.id);
                  const meta = report ? statusMeta[report.status] : null;
                  const StatusIcon = meta?.icon ?? Activity;
                  const warranty = device.warrantyUntil ? new Date(device.warrantyUntil) : null;
                  return (
                    <div
                      className="rounded-2xl border p-4"
                      key={device.externalId}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="font-bold">{device.displayName}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {device.kind === "home"
                              ? "منزلي"
                              : device.kind === "industrial"
                                ? "صناعي"
                                : "غير محدد"}{" "}
                            · <code>{device.qrCode}</code>
                          </p>
                          {device.brand || device.model || device.serialNumber ? <p className="mt-1 text-xs text-muted-foreground">{[device.brand, device.model, device.serialNumber ? `SN: ${device.serialNumber}` : null].filter(Boolean).join(" · ")}</p> : null}
                          {warranty ? <p className={`mt-1 text-xs ${warranty.getTime() < Date.now() ? "text-rose-700" : "text-emerald-700"}`}>الضمان حتى: {warranty.toLocaleDateString("ar-SY")}{warranty.getTime() < Date.now() ? " (منتهٍ)" : ""}</p> : null}
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => printReport(device)}
                          >
                            <Printer className="ml-1 h-4 w-4" />
                            تقرير
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setDeviceEdit({ externalId: device.externalId, displayName: device.displayName, kind: device.kind, locationId: device.locationId ? String(device.locationId) : "", brand: device.brand ?? "", model: device.model ?? "", capacityGpd: device.capacityGpd ? String(device.capacityGpd) : "", serialNumber: device.serialNumber ?? "", installedAt: dateInputValue(device.installedAt), warrantyUntil: dateInputValue(device.warrantyUntil), tdsBefore: device.tdsBefore ? String(device.tdsBefore) : "", tdsAfter: device.tdsAfter ? String(device.tdsAfter) : "" })}><Pencil className="ml-1 h-4 w-4" />تعديل</Button>
                          <QrCode className="h-5 w-5 text-sky-700" />
                        </div>
                      </div>
                      {deviceEdit?.externalId === device.externalId ? <form className="mt-3 grid gap-2 rounded-xl border bg-slate-50 p-3 sm:grid-cols-2" onSubmit={saveDeviceEdit}>
                        <Input required value={deviceEdit.displayName} onChange={event => setDeviceEdit(current => current ? { ...current, displayName: event.target.value } : current)} placeholder="اسم الجهاز" />
                        <select aria-label="نوع الجهاز" className="h-10 rounded-md border bg-background px-3 text-sm" value={deviceEdit.kind} onChange={event => setDeviceEdit(current => current ? { ...current, kind: event.target.value as DeviceEditDraft["kind"] } : current)}><option value="home">منزلي</option><option value="industrial">صناعي</option><option value="unspecified">غير محدد</option></select>
                        <select aria-label="موقع الجهاز" className="h-10 rounded-md border bg-background px-3 text-sm" value={deviceEdit.locationId} onChange={event => setDeviceEdit(current => current ? { ...current, locationId: event.target.value } : current)}><option value="">لا يوجد موقع مرتبط</option>{locations.filter(location => location.isCurrent).map(location => <option key={location.id} value={location.id}>{location.label}</option>)}</select>
                        <Input value={deviceEdit.serialNumber} onChange={event => setDeviceEdit(current => current ? { ...current, serialNumber: event.target.value } : current)} placeholder="الرقم التسلسلي" />
                        <Input value={deviceEdit.brand} onChange={event => setDeviceEdit(current => current ? { ...current, brand: event.target.value } : current)} placeholder="الماركة" />
                        <Input value={deviceEdit.model} onChange={event => setDeviceEdit(current => current ? { ...current, model: event.target.value } : current)} placeholder="الموديل" />
                        <Input type="number" min="1" value={deviceEdit.capacityGpd} onChange={event => setDeviceEdit(current => current ? { ...current, capacityGpd: event.target.value } : current)} placeholder="السعة GPD" />
                        <div className="grid grid-cols-2 gap-2"><Input type="number" min="0" value={deviceEdit.tdsBefore} onChange={event => setDeviceEdit(current => current ? { ...current, tdsBefore: event.target.value } : current)} placeholder="TDS الداخل" /><Input type="number" min="0" value={deviceEdit.tdsAfter} onChange={event => setDeviceEdit(current => current ? { ...current, tdsAfter: event.target.value } : current)} placeholder="TDS الخارج" /></div>
                        <label className="space-y-1 text-xs">تاريخ التركيب<Input type="date" value={deviceEdit.installedAt} onChange={event => setDeviceEdit(current => current ? { ...current, installedAt: event.target.value } : current)} /></label>
                        <label className="space-y-1 text-xs">نهاية الضمان<Input type="date" value={deviceEdit.warrantyUntil} onChange={event => setDeviceEdit(current => current ? { ...current, warrantyUntil: event.target.value } : current)} /></label>
                        <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={updateDeviceMutation.isPending}><Save className="ml-1 h-4 w-4" />حفظ التعديل</Button><Button type="button" variant="ghost" onClick={() => setDeviceEdit(null)}>إلغاء</Button></div>
                      </form> : null}
                      {report ? (
                        <>
                          <div className="mt-3 grid gap-2 sm:grid-cols-3">
                            <div className="rounded-xl bg-slate-50 p-2 text-center">
                              <p className="text-[11px] text-muted-foreground">
                                TDS الداخل / الخارج
                              </p>
                              <p className="font-bold">
                                {device.tdsBefore ?? "–"} /{" "}
                                {device.tdsAfter ?? "–"}
                              </p>
                            </div>
                            <div className="rounded-xl bg-sky-50 p-2 text-center">
                              <p className="text-[11px] text-muted-foreground">
                                كفاءة الممبرين
                              </p>
                              <p className="font-bold text-sky-800">
                                {report.rejectionRate === null
                                  ? "تحتاج قراءات"
                                  : `${report.rejectionRate}%`}
                              </p>
                            </div>
                            <div
                              className={`flex items-center justify-center gap-1 rounded-xl p-2 text-sm font-bold ${meta!.className}`}
                            >
                              <StatusIcon className="h-4 w-4" />
                              {meta!.label}
                            </div>
                          </div>
                          <div
                            className={`mt-3 rounded-xl border p-3 text-sm ${report.diagnosis.tone === "critical" ? "border-rose-200 bg-rose-50 text-rose-950" : report.diagnosis.tone === "attention" ? "border-amber-200 bg-amber-50 text-amber-950" : report.diagnosis.tone === "good" ? "border-emerald-200 bg-emerald-50 text-emerald-950" : "border-slate-200 bg-slate-50 text-slate-800"}`}
                          >
                            <p className="font-bold">
                              {report.diagnosis.title}
                            </p>
                            <p className="mt-1 text-xs leading-5">
                              {report.diagnosis.detail}
                            </p>
                            <p className="mt-2 text-[11px] opacity-75">
                              هذا تقييم لأداء الممبرين من قراءات TDS، وليس حكماً
                              على صلاحية المياه للشرب.
                            </p>
                          </div>
                          <StageManager
                            deviceId={device.id}
                            stages={report.stages as Stage[]}
                            history={historyByDevice.get(device.id) ?? []}
                            customerExternalId={externalId}
                          />
                        </>
                      ) : null}
                    </div>
                  );
                })
              ) : (
                <p className="rounded-xl border p-5 text-center text-sm text-muted-foreground">
                  لا توجد أجهزة بعد.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
        <Card className="metric-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-emerald-700" />
              المواقع
            </CardTitle>
            <CardDescription>
              حفظ الموقع اختياري. التقاط موقع جديد بالاسم نفسه ينقل السابق إلى
              السجل بدلاً من حذفه.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form className="space-y-2" onSubmit={addLocation}>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={locationName}
                  onChange={event => setLocationName(event.target.value)}
                  placeholder="اسم الموقع"
                />
                <Button type="submit" disabled={locationMutation.isPending}>
                  إضافة
                </Button>
              </div>
              <Input
                value={address}
                onChange={event => setAddress(event.target.value)}
                placeholder="وصف العنوان (اختياري)"
              />
            </form>
            <Button
              className="w-full"
              type="button"
              variant="outline"
              onClick={captureLocation}
              disabled={locationMutation.isPending}
            >
              <Crosshair className="ml-2 h-4 w-4" />
              التقاط موقعي الآن
            </Button>
            <div className="divide-y rounded-xl border">
              {locations.length ? (
                locations.map(item => (
                  <div
                    className="flex items-center justify-between gap-3 p-3"
                    key={item.externalId}
                  >
                    <div>
                      <p className="font-bold">
                        {item.label}{" "}
                        {!item.isCurrent ? (
                          <span className="mr-1 text-xs font-normal text-muted-foreground">
                            (سجل سابق)
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {item.addressDescription || "لا يوجد وصف"} ·{" "}
                        {new Date(
                          item.capturedAt ?? item.createdAt
                        ).toLocaleDateString("ar-SY")}
                      </p>
                    </div>
                    {item.latitude && item.longitude ? (
                      <a
                        className="text-sky-700"
                        href={`https://www.google.com/maps/dir/?api=1&destination=${item.latitude},${item.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="فتح الملاحة"
                      >
                        <Navigation className="h-5 w-5" />
                      </a>
                    ) : null}
                  </div>
                ))
              ) : (
                <p className="p-5 text-center text-sm text-muted-foreground">
                  لا توجد مواقع بعد.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function StageManager({
  deviceId,
  stages,
  history,
  customerExternalId,
}: {
  deviceId: number;
  stages: Stage[];
  history: Stage[];
  customerExternalId: string;
}) {
  const utils = trpc.useUtils();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [months, setMonths] = useState("6");
  const refresh = () =>
    utils.business.customers.get.invalidate({ externalId: customerExternalId });
  const update = trpc.business.devices.updateStage.useMutation({
    onSuccess: () => {
      toast.success("تم تحديث المرحلة.");
      refresh();
    },
    onError: error => toast.error(error.message),
  });
  const add = trpc.business.devices.addStage.useMutation({
    onSuccess: () => {
      toast.success("تمت إضافة المرحلة.");
      setAdding(false);
      setName("");
      refresh();
    },
    onError: error => toast.error(error.message),
  });
  const remove = trpc.business.devices.removeStage.useMutation({
    onSuccess: () => {
      toast.success("نُقلت المرحلة إلى السجل المزالي.");
      refresh();
    },
    onError: error => toast.error(error.message),
  });
  const reorder = trpc.business.devices.reorderStages.useMutation({
    onSuccess: () => refresh(),
    onError: error => toast.error(error.message),
  });
  const ordered = useMemo(
    () =>
      [...stages].sort(
        (a, b) => (a.stageNumber ?? 999) - (b.stageNumber ?? 999)
      ),
    [stages]
  );
  const move = (from: number, direction: -1 | 1) => {
    const target = from + direction;
    if (target < 0 || target >= ordered.length) return;
    const ids = ordered.map(stage => stage.externalId);
    [ids[from], ids[target]] = [ids[target]!, ids[from]!];
    reorder.mutate({ deviceId, componentExternalIds: ids });
  };
  return (
    <section className="mt-3 space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-bold">مراحل RO النشطة</p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setAdding(value => !value)}
        >
          <Plus className="ml-1 h-3.5 w-3.5" />
          إضافة مرحلة
        </Button>
      </div>
      {adding ? (
        <div className="grid gap-2 rounded-lg border border-sky-300 bg-sky-50 p-3 sm:grid-cols-[1fr_110px_auto]">
          <Input
            value={name}
            onChange={event => setName(event.target.value)}
            placeholder="اسم المرحلة"
          />
          <Input
            type="number"
            min="1"
            max="120"
            value={months}
            onChange={event => setMonths(event.target.value)}
            placeholder="العمر بالأشهر"
          />
          <Button
            size="sm"
            onClick={() => {
              if (!name.trim()) {
                toast.error("اكتب اسم المرحلة.");
                return;
              }
              add.mutate({
                deviceId,
                displayName: name,
                replacementMonths: months ? Number(months) : undefined,
              });
            }}
            disabled={add.isPending}
          >
            <Save className="ml-1 h-3.5 w-3.5" />
            حفظ
          </Button>
        </div>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        {ordered.length ? (
          ordered.map((stage, index) => (
            <StageEditorCard
              key={stage.externalId}
              stage={stage}
              saving={update.isPending || remove.isPending || reorder.isPending}
              onSave={input => update.mutate({ ...input, deviceId })}
              onRemove={() => {
                if (
                  window.confirm(
                    `هل تريد إزالة مرحلة «${stage.displayName}» من التشغيل؟ ستبقى في السجل ولن تُحذف.`
                  )
                )
                  remove.mutate({
                    deviceId,
                    componentExternalId: stage.externalId,
                  });
              }}
              onMove={direction => move(index, direction)}
              canMoveUp={index > 0}
              canMoveDown={index < ordered.length - 1}
            />
          ))
        ) : (
          <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
            لا توجد مراحل نشطة؛ أضف المرحلة الأولى يدوياً.
          </p>
        )}
      </div>
      {history.length ? (
        <details className="rounded-lg border bg-muted/30 p-3">
          <summary className="cursor-pointer text-sm font-bold">
            سجل المراحل السابقة ({history.length})
          </summary>
          <div className="mt-2 space-y-1 text-xs">
            {history.map(stage => (
              <p key={stage.externalId}>
                {stage.stageNumber ?? "–"}. {stage.displayName} —{" "}
                {stage.status === "replaced" ? "مستبدلة" : "مزالة"}
              </p>
            ))}
          </div>
        </details>
      ) : null}
    </section>
  );
}

function StageEditorCard({
  stage,
  saving,
  onSave,
  onRemove,
  onMove,
  canMoveUp,
  canMoveDown,
}: {
  stage: Stage;
  saving: boolean;
  onSave: (input: {
    componentExternalId: string;
    displayName: string;
    stageNumber: number;
    replacementMonths: number | null;
    installedAt?: Date;
  }) => void;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(stage.displayName);
  const [number, setNumber] = useState(String(stage.stageNumber ?? ""));
  const [months, setMonths] = useState(
    stage.replacementMonths ? String(stage.replacementMonths) : ""
  );
  const [installedAt, setInstalledAt] = useState(
    stage.installedAt
      ? new Date(stage.installedAt).toISOString().slice(0, 10)
      : ""
  );
  const remainingClass =
    stage.remainingDays !== null &&
    stage.remainingDays !== undefined &&
    stage.remainingDays <= 0
      ? "font-bold text-rose-700"
      : stage.remainingDays !== null &&
          stage.remainingDays !== undefined &&
          stage.remainingDays <= 30
        ? "font-bold text-amber-700"
        : "text-emerald-700";
  if (!editing)
    return (
      <div className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span>
            {stage.stageNumber ? `${stage.stageNumber}. ` : ""}
            {stage.displayName}
          </span>
          <div className="flex items-center gap-1">
            <span className={remainingClass}>
              {stage.remainingDays === null || stage.remainingDays === undefined
                ? "تاريخ غير محدد"
                : stage.remainingDays <= 0
                  ? `منتهية منذ ${Math.abs(stage.remainingDays)} يوم`
                  : `${stage.remainingDays} يوم`}
            </span>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              onClick={() => onMove(-1)}
              disabled={!canMoveUp || saving}
              aria-label="تحريك لأعلى"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              onClick={() => onMove(1)}
              disabled={!canMoveDown || saving}
              aria-label="تحريك لأسفل"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              onClick={() => setEditing(true)}
              aria-label="تعديل المرحلة"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>
    );
  return (
    <div className="space-y-2 rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm">
      <p className="font-bold text-sky-950">تعديل مرحلة RO</p>
      <div className="grid grid-cols-[72px_1fr] gap-2">
        <Input
          type="number"
          min="1"
          max="30"
          value={number}
          onChange={event => setNumber(event.target.value)}
          aria-label="رقم المرحلة"
        />
        <Input
          value={name}
          onChange={event => setName(event.target.value)}
          aria-label="اسم المرحلة"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Input
          type="number"
          min="1"
          max="120"
          value={months}
          onChange={event => setMonths(event.target.value)}
          placeholder="العمر بالأشهر"
        />
        <Input
          type="date"
          value={installedAt}
          onChange={event => setInstalledAt(event.target.value)}
          aria-label="تاريخ التركيب"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() => {
            const stageNumber = Number(number);
            if (
              !name.trim() ||
              !Number.isInteger(stageNumber) ||
              stageNumber < 1
            ) {
              toast.error("اكتب اسم المرحلة ورقمها بشكل صحيح.");
              return;
            }
            onSave({
              componentExternalId: stage.externalId,
              displayName: name,
              stageNumber,
              replacementMonths: months ? Number(months) : null,
              installedAt: installedAt
                ? new Date(`${installedAt}T00:00:00`)
                : undefined,
            });
            setEditing(false);
          }}
          disabled={saving}
        >
          <Save className="ml-1 h-3.5 w-3.5" />
          حفظ
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setEditing(false)}
          disabled={saving}
        >
          <X className="ml-1 h-3.5 w-3.5" />
          إلغاء
        </Button>
        <Button
          size="sm"
          variant="destructive"
          onClick={onRemove}
          disabled={saving}
        >
          <Trash2 className="ml-1 h-3.5 w-3.5" />
          إزالة
        </Button>
      </div>
    </div>
  );
}
