import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { ArrowRight, Factory, Loader2, PackageCheck, PlusCircle } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";
import { useLocation, useRoute } from "wouter";

const projectLabels: Record<string, string> = { inquiry: "طلب جديد", quoted: "عرض سعر", approved: "موافق عليه", manufacturing: "تصنيع", installed: "تركيب", delivered: "مسلّم", cancelled: "ملغى" };
const orderLabels: Record<string, string> = { planned: "مخطط", in_progress: "قيد التصنيع", paused: "موقوف", completed: "مكتمل", cancelled: "ملغى" };
const stageLabels: Record<string, string> = { pending: "بانتظار البدء", in_progress: "قيد التنفيذ", completed: "مكتملة", skipped: "متجاوزة" };

export default function ProjectDetailPage() {
  const [, params] = useRoute("/projects/:externalId");
  const [, setLocation] = useLocation();
  const externalId = params?.externalId ?? "";
  const detail = trpc.operations.projects.get.useQuery({ externalId }, { enabled: Boolean(externalId) });
  const inventory = trpc.operations.inventory.list.useQuery();
  const utils = trpc.useUtils();
  const [description, setDescription] = useState("");
  const [productId, setProductId] = useState("");
  const [planned, setPlanned] = useState("1");
  const [quoteUsd, setQuoteUsd] = useState("");
  const [quoteSyp, setQuoteSyp] = useState("");
  const [warrantyUntil, setWarrantyUntil] = useState("");
  const [manufacturingStart, setManufacturingStart] = useState("");
  const [manufacturingNotes, setManufacturingNotes] = useState("");
  const [manufacturingStages, setManufacturingStages] = useState("");

  const invalidateProject = () => { utils.operations.projects.get.invalidate({ externalId }); utils.operations.projects.list.invalidate(); };
  const addItem = trpc.operations.projects.addItem.useMutation({ onSuccess() { toast.success("تمت إضافة المكوّن للمشروع"); setDescription(""); setProductId(""); setPlanned("1"); invalidateProject(); }, onError(error) { toast.error(error.message); } });
  const setProjectStatus = trpc.operations.projects.status.useMutation({ onSuccess: invalidateProject, onError(error) { toast.error(error.message); } });
  const withdraw = trpc.operations.projects.withdraw.useMutation({ onSuccess() { toast.success("تم سحب المكوّن واحتساب تكلفته الفعلية"); invalidateProject(); utils.operations.inventory.list.invalidate(); }, onError(error) { toast.error(error.message); } });
  const updateQuote = trpc.operations.projects.updateQuote.useMutation({ onSuccess() { toast.success("تم حفظ عرض السعر والضمان بسجل تدقيق"); invalidateProject(); }, onError(error) { toast.error(error.message); } });
  const createManufacturing = trpc.operations.projects.createManufacturingOrder.useMutation({ onSuccess(result) { toast.success(`تم فتح أمر التصنيع ${result.displayNumber}`); setManufacturingNotes(""); setManufacturingStages(""); setManufacturingStart(""); invalidateProject(); }, onError(error) { toast.error(error.message); } });
  const updateManufacturing = trpc.operations.projects.updateManufacturingOrder.useMutation({ onSuccess() { toast.success("تم تحديث حالة أمر التصنيع"); invalidateProject(); }, onError(error) { toast.error(error.message); } });
  const updateStage = trpc.operations.projects.updateManufacturingStage.useMutation({ onSuccess() { toast.success("تم تحديث مرحلة التصنيع"); invalidateProject(); }, onError(error) { toast.error(error.message); } });

  const submitItem = (event: FormEvent) => {
    event.preventDefault();
    if (!productId && !description.trim()) { toast.error("اختر صنفاً أو اكتب وصف مكوّن مخصص."); return; }
    addItem.mutate({ projectExternalId: externalId, productId: productId ? Number(productId) : undefined, description: description || "مكوّن مخصص", quantityPlanned: Number(planned) });
  };
  const submitManufacturing = (event: FormEvent) => {
    event.preventDefault();
    createManufacturing.mutate({ projectExternalId: externalId, plannedStartAt: manufacturingStart ? new Date(`${manufacturingStart}T00:00:00.000Z`).toISOString() : undefined, notes: manufacturingNotes || undefined, stages: manufacturingStages.split("\n").map(stage => stage.trim()).filter(Boolean) });
  };

  if (detail.isLoading) return <div className="grid min-h-60 place-items-center"><Loader2 className="animate-spin" /></div>;
  if (!detail.data) return <div className="p-6">تعذر تحميل المشروع.</div>;
  const { project, items, manufacturingOrders } = detail.data;
  const profitUsd = Number(project.quotedUsd) - Number(project.actualCostUsd);
  const profitSyp = Number(project.quotedSyp) - Number(project.actualCostSyp);
  const openOrder = manufacturingOrders.find(order => ["planned", "in_progress", "paused"].includes(order.status));

  return <div className="space-y-6" dir="rtl">
    <Button variant="ghost" onClick={() => setLocation("/projects")}><ArrowRight className="ml-2 h-4 w-4" />العودة إلى المشاريع</Button>
    <section className="rounded-3xl bg-gradient-to-l from-violet-800 to-fuchsia-700 p-6 text-white"><p className="text-sm text-violet-100">{project.displayNumber}</p><h1 className="mt-1 text-2xl font-extrabold">محطة صناعية — {projectLabels[project.status]}</h1><p className="mt-2 text-sm">الربحية الفعلية: ${profitUsd.toFixed(2)} · {profitSyp.toFixed(0)} ل.س</p></section>
    <div className="grid gap-5 xl:grid-cols-2">
      <Card className="metric-card"><CardHeader><CardTitle className="flex items-center gap-2"><Factory className="h-5 w-5 text-violet-700" />مرحلة المشروع</CardTitle><CardDescription>تُحفظ كل مرحلة في سجل التدقيق وتؤثر في السماح بسحب المكونات.</CardDescription></CardHeader><CardContent className="grid grid-cols-2 gap-2 sm:grid-cols-3">{Object.entries(projectLabels).map(([status, label]) => <Button key={status} size="sm" variant={project.status === status ? "default" : "outline"} disabled={setProjectStatus.isPending} onClick={() => setProjectStatus.mutate({ externalId, status: status as "inquiry" | "quoted" | "approved" | "manufacturing" | "installed" | "delivered" | "cancelled" })}>{label}</Button>)}</CardContent></Card>
      <Card className="metric-card"><CardHeader><CardTitle>عرض السعر والضمان</CardTitle><CardDescription>القيم مستقلة حسب العملة وتُستخدم الربحية الفعلية التكاليف المسحوبة فقط.</CardDescription></CardHeader><CardContent><div className="grid gap-3 sm:grid-cols-3"><Input type="number" min="0" step="0.01" value={quoteUsd} onChange={event => setQuoteUsd(event.target.value)} placeholder={`USD الحالي: ${project.quotedUsd}`} /><Input type="number" min="0" step="0.01" value={quoteSyp} onChange={event => setQuoteSyp(event.target.value)} placeholder={`ل.س الحالي: ${project.quotedSyp}`} /><Input type="date" value={warrantyUntil} onChange={event => setWarrantyUntil(event.target.value)} /></div><p className="mt-2 text-xs text-muted-foreground">الضمان الحالي: {project.warrantyUntil ? new Date(project.warrantyUntil).toLocaleDateString("ar-SY") : "غير محدد"}</p><Button className="mt-3 w-full" disabled={updateQuote.isPending} onClick={() => updateQuote.mutate({ externalId, quotedUsd: quoteUsd === "" ? Number(project.quotedUsd) : Number(quoteUsd), quotedSyp: quoteSyp === "" ? Number(project.quotedSyp) : Number(quoteSyp), warrantyUntil: warrantyUntil || undefined })}>{updateQuote.isPending ? <Loader2 className="ml-2 h-4 w-4" /> : null}حفظ العرض والضمان</Button></CardContent></Card>
      <Card className="metric-card xl:col-span-2"><CardHeader><CardTitle className="flex items-center gap-2"><Factory className="h-5 w-5 text-fuchsia-700" />أمر تصنيع المحطة</CardTitle><CardDescription>الأمر سجل مستقل عن حالة المشروع؛ لا يخصم المخزون تلقائياً، ويُسحب كل مكوّن من قسم المكونات عند الحاجة.</CardDescription></CardHeader><CardContent className="space-y-4">{!openOrder ? <form className="grid gap-3 lg:grid-cols-3" onSubmit={submitManufacturing}><Input type="date" value={manufacturingStart} onChange={event => setManufacturingStart(event.target.value)} /><Textarea className="lg:col-span-2" value={manufacturingNotes} onChange={event => setManufacturingNotes(event.target.value)} placeholder="ملاحظات أمر التصنيع (اختيارية)" /><Textarea className="lg:col-span-2" value={manufacturingStages} onChange={event => setManufacturingStages(event.target.value)} placeholder="مراحل مخصصة، كل مرحلة في سطر. عند تركها فارغة تُستخدم مراحل تجهيز المكونات والتجميع والاختبار والتجهيز للتركيب." /><Button type="submit" disabled={createManufacturing.isPending || !["approved", "manufacturing"].includes(project.status)}>{createManufacturing.isPending ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}فتح أمر تصنيع</Button>{!["approved", "manufacturing"].includes(project.status) ? <p className="text-xs text-amber-700 lg:col-span-3">اعتمد المشروع أولاً قبل فتح أمر تصنيع.</p> : null}</form> : null}<div className="space-y-3">{manufacturingOrders.map(order => <div className="rounded-2xl border p-4" key={order.externalId}><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-extrabold">{order.displayNumber} · {orderLabels[order.status]}</p><p className="text-xs text-muted-foreground">مخطط: {order.plannedStartAt ? new Date(order.plannedStartAt).toLocaleDateString("ar-SY") : "غير محدد"}{order.notes ? ` · ${order.notes}` : ""}</p></div>{!["completed", "cancelled"].includes(order.status) ? <div className="flex flex-wrap gap-1">{Object.entries(orderLabels).map(([status, label]) => <Button key={status} size="sm" variant={order.status === status ? "default" : "outline"} disabled={updateManufacturing.isPending} onClick={() => updateManufacturing.mutate({ externalId: order.externalId, status: status as "planned" | "in_progress" | "paused" | "completed" | "cancelled" })}>{label}</Button>)}</div> : null}</div><div className="mt-3 grid gap-2 md:grid-cols-2">{order.stages.map(stage => <div className="rounded-xl bg-muted/40 p-3" key={stage.id}><div className="flex items-center justify-between gap-2"><p className="font-semibold">{stage.position}. {stage.name}</p><span className="text-xs text-muted-foreground">{stageLabels[stage.status]}</span></div>{!["completed", "cancelled"].includes(order.status) ? <div className="mt-2 flex flex-wrap gap-1">{Object.entries(stageLabels).map(([status, label]) => <Button key={status} size="sm" variant={stage.status === status ? "default" : "outline"} disabled={updateStage.isPending} onClick={() => updateStage.mutate({ orderExternalId: order.externalId, stageId: stage.id, status: status as "pending" | "in_progress" | "completed" | "skipped" })}>{label}</Button>)}</div> : null}</div>)}</div></div>)}</div></CardContent></Card>
      <Card className="metric-card"><CardHeader><CardTitle className="flex items-center gap-2"><PlusCircle className="h-5 w-5 text-emerald-700" />مكوّن جديد</CardTitle><CardDescription>اختر صنفاً من المخزون إن أردت سحبه لاحقاً، أو اكتب وصفاً لمكوّن مخصص غير مخزني.</CardDescription></CardHeader><CardContent><form className="grid gap-3 sm:grid-cols-2" onSubmit={submitItem}><select className="h-10 rounded-md border bg-background px-3 text-sm" value={productId} onChange={event => { setProductId(event.target.value); if (event.target.value) { const item = inventory.data?.find(row => row.product.id === Number(event.target.value)); if (item) setDescription(item.product.name); } }}><option value="">مكوّن مخصص بلا مخزون</option>{inventory.data?.map(row => <option key={row.product.id} value={row.product.id}>{row.product.name} — الرصيد {row.quantity}</option>)}</select><Input value={description} onChange={event => setDescription(event.target.value)} placeholder="الوصف أو اسم المكوّن" /><Input type="number" min="0.001" value={planned} onChange={event => setPlanned(event.target.value)} placeholder="الكمية المخططة" /><Button type="submit" disabled={addItem.isPending}>{addItem.isPending ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}إضافة</Button></form></CardContent></Card>
    </div>
    <Card className="metric-card"><CardHeader><CardTitle className="flex items-center gap-2"><PackageCheck className="h-5 w-5 text-sky-700" />مكونات المشروع</CardTitle><CardDescription>السحب يدقق رصيد الصنف ويسجل حركة مخزون وتكلفة فعلية للمشروع.</CardDescription></CardHeader><CardContent><div className="divide-y rounded-xl border">{items.length ? items.map(item => <div className="flex items-center justify-between gap-3 p-3" key={item.id}><div><p className="font-bold">{item.description}</p><p className="text-xs text-muted-foreground">مخطط {item.quantityPlanned} · مسحوب {item.quantityWithdrawn}{item.productId ? " · مكوّن مخزني" : " · مكوّن مخصص"}</p></div>{item.productId ? <Button size="sm" variant="outline" disabled={withdraw.isPending} onClick={() => withdraw.mutate({ projectExternalId: externalId, itemId: item.id, quantity: Number(item.quantityPlanned) - Number(item.quantityWithdrawn) })}>سحب المتبقي</Button> : null}</div>) : <p className="p-6 text-center text-sm text-muted-foreground">لا توجد مكونات بعد.</p>}</div></CardContent></Card>
  </div>;
}
