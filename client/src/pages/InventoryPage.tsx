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
import { AlertTriangle, Boxes, Loader2, PackagePlus } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";

export default function InventoryPage() {
  const [name, setName] = useState("");
  const [reorderLevel, setReorderLevel] = useState("0");
  const [priceUsd, setPriceUsd] = useState("0");
  const [priceSyp, setPriceSyp] = useState("0");
  const [purchaseUsd, setPurchaseUsd] = useState("0");
  const [purchaseSyp, setPurchaseSyp] = useState("0");
  const [pricingMethod, setPricingMethod] = useState<"usd_only" | "syp_only" | "independent" | "automatic">("independent");
  const [replacementMonths, setReplacementMonths] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [barcode, setBarcode] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [productStatus, setProductStatus] = useState<"active" | "inactive" | "unavailable" | "needs_review">("active");
  const [categoryName, setCategoryName] = useState("");
  const [purchaseProductId, setPurchaseProductId] = useState("");
  const [purchaseQuantity, setPurchaseQuantity] = useState("");
  const [purchaseCostUsd, setPurchaseCostUsd] = useState("");
  const [purchaseCostSyp, setPurchaseCostSyp] = useState("");
  const [purchaseSupplierId, setPurchaseSupplierId] = useState("");
  const [serialNumbers, setSerialNumbers] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");
  const [adjustProductId, setAdjustProductId] = useState("");
  const [adjustQuantity, setAdjustQuantity] = useState("");
  const [adjustType, setAdjustType] = useState<"damage" | "adjustment" | "customer_return" | "supplier_return" | "sample">("adjustment");
  const [adjustNote, setAdjustNote] = useState("");
  const inventory = trpc.operations.inventory.list.useQuery();
  const categories = trpc.operations.inventory.categories.useQuery();
  const suppliers = trpc.operations.inventory.suppliers.useQuery();
  const utils = trpc.useUtils();

  const createProduct = trpc.operations.inventory.createProduct.useMutation({
    onSuccess(product) {
      toast.success(
        product.status === "needs_review"
          ? "أُنشئ صنف مؤقت يحتاج مراجعة الاسم"
          : "تم حفظ الصنف"
      );
      setName("");
      setPriceUsd("0"); setPriceSyp("0"); setPurchaseUsd("0"); setPurchaseSyp("0"); setReplacementMonths(""); setCategoryId(""); setBarcode(""); setQrCode(""); setProductStatus("active");
      utils.operations.inventory.list.invalidate();
    },
    onError(error) {
      toast.error(error.message);
    },
  });
  const updateProduct = trpc.operations.inventory.updateProduct.useMutation({ onSuccess() { toast.success("تم تحديث الصنف."); utils.operations.inventory.list.invalidate(); }, onError(error) { toast.error(error.message); } });
  const receivePurchase = trpc.operations.inventory.receivePurchase.useMutation(
    {
      onSuccess(result) {
        toast.success(
          `تم استلام الشراء ${result.displayNumber} وزيادة الرصيد${result.serialUnits ? `، وإضافة ${result.serialUnits} وحدات متسلسلة` : ""}`
        );
        setPurchaseProductId("");
        setPurchaseQuantity("");
        setPurchaseCostUsd(""); setPurchaseCostSyp("");
        setSerialNumbers("");
        utils.operations.inventory.list.invalidate();
      },
      onError(error) {
        toast.error(error.message);
      },
    }
  );
  const createSupplier = trpc.operations.inventory.createSupplier.useMutation({
    onSuccess(result) {
      toast.success(`تم حفظ المورد ${result.name}`);
      setSupplierName("");
      setSupplierPhone("");
      setPurchaseSupplierId(String(result.id));
      utils.operations.inventory.suppliers.invalidate();
    },
    onError(error) {
      toast.error(error.message);
    },
  });
  const createCategory = trpc.operations.inventory.createCategory.useMutation({ onSuccess(category) { toast.success(`تم حفظ التصنيف ${category.name}`); setCategoryName(""); setCategoryId(String(category.id)); utils.operations.inventory.categories.invalidate(); }, onError(error) { toast.error(error.message); } });
  const updateCategory = trpc.operations.inventory.updateCategory.useMutation({ onSuccess() { toast.success("تم تحديث التصنيف."); utils.operations.inventory.categories.invalidate(); utils.operations.inventory.list.invalidate(); }, onError(error) { toast.error(error.message); } });
  const adjustInventory = trpc.operations.inventory.adjust.useMutation({ onSuccess(result) { toast.success(`تم تسجيل الحركة. الرصيد بعد التعديل: ${result.balanceAfter}`); setAdjustQuantity(""); setAdjustNote(""); utils.operations.inventory.list.invalidate(); }, onError(error) { toast.error(error.message); } });
  const submitProduct = (event: FormEvent) => {
    event.preventDefault();
    createProduct.mutate({
      name: name || undefined,
      categoryId: categoryId ? Number(categoryId) : undefined,
      barcode: barcode || undefined,
      qrCode: qrCode || undefined,
      status: productStatus,
      reorderLevel: Number(reorderLevel || 0),
      salePriceUsd: Number(priceUsd || 0),
      salePriceSyp: Number(priceSyp || 0),
      purchaseCostUsd: Number(purchaseUsd || 0),
      purchaseCostSyp: Number(purchaseSyp || 0),
      pricingMethod,
      replacementMonths: replacementMonths ? Number(replacementMonths) : undefined,
    });
  };
  const submitPurchase = (event: FormEvent) => {
    event.preventDefault();
    const serials = serialNumbers
      .split(/[\n,]+/)
      .map(value => value.trim())
      .filter(Boolean);
    if (!purchaseProductId) {
      toast.error("اختر الصنف أولاً.");
      return;
    }
    receivePurchase.mutate({
      productId: Number(purchaseProductId),
      quantity: Number(purchaseQuantity),
      unitCostUsd: purchaseCostUsd ? Number(purchaseCostUsd) : undefined,
      unitCostSyp: purchaseCostSyp ? Number(purchaseCostSyp) : undefined,
      supplierId: purchaseSupplierId ? Number(purchaseSupplierId) : undefined,
      serialNumbers: serials.length ? serials : undefined,
    });
  };
  const submitAdjustment = (event: FormEvent) => {
    event.preventDefault();
    if (!adjustProductId || !adjustQuantity || Number(adjustQuantity) === 0) { toast.error("اختر الصنف وأدخل كمية غير صفرية."); return; }
    adjustInventory.mutate({ productId: Number(adjustProductId), quantityDelta: Number(adjustQuantity), type: adjustType, note: adjustNote || undefined });
  };
  const submitProductUpdate = (event: FormEvent<HTMLFormElement>, externalId: string) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); const numeric = (key: string) => { const value = String(data.get(key) ?? ""); return value === "" ? undefined : Number(value); };
    updateProduct.mutate({ externalId, name: String(data.get("name") ?? ""), categoryId: data.get("categoryId") ? Number(data.get("categoryId")) : null, barcode: String(data.get("barcode") ?? "") || null, qrCode: String(data.get("qrCode") ?? "") || null, status: String(data.get("status")) as "active" | "inactive" | "unavailable" | "needs_review", salePriceUsd: numeric("salePriceUsd"), salePriceSyp: numeric("salePriceSyp"), purchaseCostUsd: numeric("purchaseCostUsd"), purchaseCostSyp: numeric("purchaseCostSyp"), replacementMonths: numeric("replacementMonths") ?? null, reorderLevel: numeric("reorderLevel") });
  };
  const submitCategoryUpdate = (event: FormEvent<HTMLFormElement>, id: number) => { event.preventDefault(); const data = new FormData(event.currentTarget); updateCategory.mutate({ id, name: String(data.get("name") ?? ""), isActive: data.get("isActive") === "on" }); };

  return (
    <div className="space-y-6" dir="rtl">
      <section>
        <p className="text-sm text-sky-700">رصيد فعلي</p>
        <h1 className="text-2xl font-extrabold">المخزون والأصناف</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          لا يُعدّل الرصيد يدوياً؛ كل تغيير محفوظ كحركة مخزون مرجعية.
        </p>
      </section>
      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="metric-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PackagePlus className="h-5 w-5 text-sky-700" />
              صنف جديد
            </CardTitle>
            <CardDescription>
              الاسم اختياري، وعند تخطيه يُنشأ اسم مؤقت للمراجعة.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={submitProduct}>
              <div className="space-y-2">
                <Label>
                  اسم الصنف{" "}
                  <span className="text-muted-foreground">(اختياري)</span>
                </Label>
                <Input
                  value={name}
                  onChange={event => setName(event.target.value)}
                  placeholder="مثال: شمعة كربون صلب"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>الحد الأدنى</Label>
                  <Input
                    type="number"
                    min="0"
                    value={reorderLevel}
                    onChange={event => setReorderLevel(event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>سعر البيع USD</Label>
                  <Input
                    type="number"
                    min="0"
                    value={priceUsd}
                    onChange={event => setPriceUsd(event.target.value)}
                  />
                </div>
                <div className="space-y-2"><Label>سعر البيع ل.س</Label><Input type="number" min="0" value={priceSyp} onChange={event => setPriceSyp(event.target.value)} /></div>
                <div className="space-y-2"><Label>تكلفة USD</Label><Input type="number" min="0" value={purchaseUsd} onChange={event => setPurchaseUsd(event.target.value)} /></div>
                <div className="space-y-2"><Label>تكلفة ل.س</Label><Input type="number" min="0" value={purchaseSyp} onChange={event => setPurchaseSyp(event.target.value)} /></div>
                <div className="space-y-2"><Label>طريقة التسعير</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={pricingMethod} onChange={event => setPricingMethod(event.target.value as typeof pricingMethod)}><option value="independent">مستقل بالدولار والليرة</option><option value="usd_only">دولار فقط</option><option value="syp_only">ليرة فقط</option><option value="automatic">تلقائي</option></select></div>
                <div className="space-y-2"><Label>مدة التبديل بالشهر</Label><Input type="number" min="1" max="120" value={replacementMonths} onChange={event => setReplacementMonths(event.target.value)} placeholder="اختياري" /></div>
                <div className="space-y-2"><Label>التصنيف</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={categoryId} onChange={event => setCategoryId(event.target.value)}><option value="">بلا تصنيف</option>{categories.data?.filter(category => category.isActive).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></div>
                <div className="space-y-2"><Label>حالة الصنف</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={productStatus} onChange={event => setProductStatus(event.target.value as typeof productStatus)}><option value="active">نشط</option><option value="inactive">غير نشط</option><option value="unavailable">غير متاح</option><option value="needs_review">يحتاج مراجعة</option></select></div>
                <div className="space-y-2"><Label>الباركود <span className="text-muted-foreground">(اختياري)</span></Label><Input dir="ltr" value={barcode} onChange={event => setBarcode(event.target.value)} placeholder="مثال: MEM-80-001" /></div>
                <div className="space-y-2"><Label>رمز QR <span className="text-muted-foreground">(اختياري)</span></Label><Input dir="ltr" value={qrCode} onChange={event => setQrCode(event.target.value)} placeholder="ينشأ تلقائياً عند التخطي" /></div>
              </div>
              <p className="text-xs text-muted-foreground">تُحفظ قيمتا الدولار والليرة مستقلتين؛ لا يحوّل النظام إحداهما تلقائياً داخل سعر الصنف.</p>
              <Button
                className="w-full"
                type="submit"
                disabled={createProduct.isPending}
              >
                {createProduct.isPending ? (
                  <Loader2 className="ml-2 h-4 w-4 animate-spin" />
                ) : null}
                حفظ الصنف
              </Button>
            </form>
          </CardContent>
        </Card>
        <Card className="metric-card">
          <CardHeader><CardTitle>تصنيف جديد</CardTitle><CardDescription>نظّم الشمعات والممبرينات والملحقات لتسهيل البحث والتقارير لاحقاً.</CardDescription></CardHeader>
          <CardContent className="space-y-3"><form className="space-y-3" onSubmit={event => { event.preventDefault(); createCategory.mutate({ name: categoryName }); }}><Input required value={categoryName} onChange={event => setCategoryName(event.target.value)} placeholder="مثال: ممبرينات RO" /><Button className="w-full" type="submit" disabled={createCategory.isPending}>حفظ التصنيف</Button></form>{categories.data?.length ? <div className="max-h-44 space-y-2 overflow-auto border-t pt-3">{categories.data.map(category => <form key={category.id} className="flex items-center gap-2" onSubmit={event => submitCategoryUpdate(event, category.id)}><Input name="name" defaultValue={category.name} className="h-9" /><label className="flex items-center gap-1 text-xs whitespace-nowrap"><input name="isActive" type="checkbox" defaultChecked={category.isActive} />نشط</label><Button type="submit" size="sm" variant="outline" disabled={updateCategory.isPending}>حفظ</Button></form>)}</div> : null}</CardContent>
        </Card>
        <Card className="metric-card">
          <CardHeader>
            <CardTitle>استلام شراء</CardTitle>
            <CardDescription>
              اختر الصنف والمورد بالاسم ثم أدخل الكمية. أضف الأرقام التسلسلية
              فقط للقطع التي تحمل رقماً منفرداً.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={submitPurchase}>
              <div className="space-y-2">
                <Label>الصنف</Label>
                <select
                  required
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  value={purchaseProductId}
                  onChange={event => setPurchaseProductId(event.target.value)}
                >
                  <option value="">اختر الصنف…</option>
                  {inventory.data?.map(row => (
                    <option key={row.product.id} value={row.product.id}>
                      {row.product.name} — الرصيد {row.quantity}{" "}
                      {row.product.unit}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label>
                  المورد{" "}
                  <span className="text-muted-foreground">(اختياري)</span>
                </Label>
                <select
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  value={purchaseSupplierId}
                  onChange={event => setPurchaseSupplierId(event.target.value)}
                >
                  <option value="">بدون مورد محدد</option>
                  {suppliers.data
                    ?.filter(supplier => supplier.status === "active")
                    .map(supplier => (
                      <option key={supplier.id} value={supplier.id}>
                        {supplier.name}
                        {supplier.phone ? ` — ${supplier.phone}` : ""}
                      </option>
                    ))}
                </select>
              </div>
              <Input
                required
                type="number"
                min="0.001"
                value={purchaseQuantity}
                onChange={event => setPurchaseQuantity(event.target.value)}
                placeholder="الكمية"
              />
              <div className="grid grid-cols-2 gap-2"><Input type="number" min="0" value={purchaseCostUsd} onChange={event => setPurchaseCostUsd(event.target.value)} placeholder="تكلفة USD (اختياري)" /><Input type="number" min="0" value={purchaseCostSyp} onChange={event => setPurchaseCostSyp(event.target.value)} placeholder="تكلفة ل.س (اختيارية)" /></div>
              <div className="space-y-1">
                <Label>
                  أرقام تسلسلية{" "}
                  <span className="text-muted-foreground">(اختيارية)</span>
                </Label>
                <textarea
                  className="min-h-20 w-full rounded-md border bg-background p-2 font-mono text-sm"
                  dir="ltr"
                  value={serialNumbers}
                  onChange={event => setSerialNumbers(event.target.value)}
                  placeholder={"SN-001\nSN-002"}
                />
                <p className="text-xs text-muted-foreground">
                  اكتب رقماً في كل سطر أو افصل بفاصلة. يجب أن يساوي عددها كمية
                  الاستلام الصحيحة.
                </p>
              </div>
              <Button
                className="w-full"
                type="submit"
                disabled={receivePurchase.isPending}
              >
                {receivePurchase.isPending ? (
                  <Loader2 className="ml-2 h-4 w-4 animate-spin" />
                ) : null}
                استلام الشراء
              </Button>
            </form>
          </CardContent>
        </Card>
        <Card className="metric-card">
          <CardHeader>
            <CardTitle>مورد جديد</CardTitle>
            <CardDescription>
              يمكن اختيار المورد الذي تحفظه تلقائياً في عملية الاستلام الحالية.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-3"
              onSubmit={event => {
                event.preventDefault();
                createSupplier.mutate({
                  name: supplierName || undefined,
                  phone: supplierPhone || undefined,
                });
              }}
            >
              <Input
                value={supplierName}
                onChange={event => setSupplierName(event.target.value)}
                placeholder="اسم المورد"
              />
              <Input
                dir="ltr"
                value={supplierPhone}
                onChange={event => setSupplierPhone(event.target.value)}
                placeholder="رقم الهاتف (اختياري)"
              />
              <Button
                className="w-full"
                type="submit"
                disabled={createSupplier.isPending}
              >
                حفظ المورد
              </Button>
            </form>
          </CardContent>
        </Card>
        <Card className="metric-card">
          <CardHeader>
            <CardTitle>جرد أو تعديل مخزون</CardTitle>
            <CardDescription>يسجّل حركة مرجعية ولا يغيّر الرصيد مباشرة. استخدم رقماً سالباً للتلف أو العينة أو إرجاع المورد.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={submitAdjustment}>
              <select required className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={adjustProductId} onChange={event => setAdjustProductId(event.target.value)}>
                <option value="">اختر الصنف…</option>
                {inventory.data?.map(row => <option key={row.product.id} value={row.product.id}>{row.product.name} — الرصيد {row.quantity}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <Input required type="number" step="0.001" value={adjustQuantity} onChange={event => setAdjustQuantity(event.target.value)} placeholder="+ أو - الكمية" />
                <select className="h-10 rounded-md border bg-background px-3 text-sm" value={adjustType} onChange={event => setAdjustType(event.target.value as typeof adjustType)}>
                  <option value="adjustment">تصحيح جرد</option><option value="damage">تلف</option><option value="customer_return">مرتجع زبون</option><option value="supplier_return">إرجاع مورد</option><option value="sample">عينة</option>
                </select>
              </div>
              <Input value={adjustNote} onChange={event => setAdjustNote(event.target.value)} placeholder="سبب الحركة (اختياري)" />
              <Button className="w-full" type="submit" disabled={adjustInventory.isPending}>{adjustInventory.isPending ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : null}تسجيل الحركة</Button>
            </form>
          </CardContent>
        </Card>
        <Card className="metric-card xl:col-span-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Boxes className="h-5 w-5 text-emerald-700" />
              دليل الأصناف
            </CardTitle>
            <CardDescription>
              الرصيد الحالي محسوب من الحركات؛ افتح استلام الشراء لإضافة كمية
              جديدة أو أرقام متسلسلة.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {inventory.isLoading ? (
              <div className="flex justify-center p-8">
                <Loader2 className="animate-spin text-sky-700" />
              </div>
            ) : (
              <div className="divide-y rounded-xl border">
                {inventory.data?.length ? (
                  inventory.data.map(row => {
                    const low =
                      Number(row.quantity) <= Number(row.product.reorderLevel);
                    return (
                      <div
                        className="flex items-center justify-between gap-4 px-4 py-3"
                        key={row.product.externalId}
                      >
                        <div>
                          <p className="font-bold">{row.product.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {row.categoryName ? `${row.categoryName} · ` : ""}{row.product.unit} · ${row.product.salePriceUsd} · {row.product.salePriceSyp} ل.س
                          </p>
                          <p className="mt-1 text-[11px] text-muted-foreground"><code>{row.product.barcode || row.product.qrCode}</code> · {row.product.status === "active" ? "نشط" : row.product.status === "inactive" ? "غير نشط" : row.product.status === "unavailable" ? "غير متاح" : "يحتاج مراجعة"}</p>
                          <details className="mt-2 min-w-72 rounded-lg border bg-muted/20 p-2 text-right"><summary className="cursor-pointer text-xs font-semibold">تعديل الصنف</summary><form className="mt-2 grid gap-2 sm:grid-cols-2" onSubmit={event => submitProductUpdate(event, row.product.externalId)}><Input required name="name" defaultValue={row.product.name} placeholder="اسم الصنف" /><select name="categoryId" defaultValue={row.product.categoryId ?? ""} className="h-10 rounded-md border bg-background px-2 text-sm"><option value="">بلا تصنيف</option>{categories.data?.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select><Input name="barcode" dir="ltr" defaultValue={row.product.barcode ?? ""} placeholder="الباركود" /><Input name="qrCode" dir="ltr" defaultValue={row.product.qrCode ?? ""} placeholder="رمز QR" /><select name="status" defaultValue={row.product.status} className="h-10 rounded-md border bg-background px-2 text-sm"><option value="active">نشط</option><option value="inactive">غير نشط</option><option value="unavailable">غير متاح</option><option value="needs_review">يحتاج مراجعة</option></select><span /><Input name="salePriceUsd" type="number" min="0" defaultValue={row.product.salePriceUsd} placeholder="سعر البيع USD" /><Input name="salePriceSyp" type="number" min="0" defaultValue={row.product.salePriceSyp} placeholder="سعر البيع ل.س" /><Input name="purchaseCostUsd" type="number" min="0" defaultValue={row.product.purchaseCostUsd} placeholder="التكلفة USD" /><Input name="purchaseCostSyp" type="number" min="0" defaultValue={row.product.purchaseCostSyp} placeholder="التكلفة ل.س" /><Input name="replacementMonths" type="number" min="1" max="120" defaultValue={row.product.replacementMonths ?? ""} placeholder="مدة التبديل (شهر)" /><Input name="reorderLevel" type="number" min="0" defaultValue={row.product.reorderLevel} placeholder="الحد الأدنى" /><Button className="sm:col-span-2" type="submit" size="sm" disabled={updateProduct.isPending}>حفظ تعديل الصنف</Button></form></details>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-extrabold ${low ? "text-rose-600" : "text-emerald-700"}`}
                          >
                            {row.quantity}
                          </span>
                          {low && (
                            <AlertTriangle className="h-4 w-4 text-rose-600" />
                          )}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="p-6 text-center text-sm text-muted-foreground">
                    لا توجد أصناف بعد.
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
