import { describe, expect, it } from "vitest";
import { appointmentDescriptionActions, canManageTelegramAdmins, classifyTelegramMaintenanceAttachment, customerActions, customerSearchResultActions, deliverPendingOperationalAlerts, expenseCategorySkipActions, expenseCurrencyActions, expenseDescriptionSkipActions, formatDashboardMessage, formatHelpMessage, invoiceDetailActions, isApprovedPersonalAdminContact, isApprovedTelegramAdminId, maintenanceActions, MENU, optionalMaintenanceMediaActions, parseRoSaleSpecs, parseTelegramAppointmentDateTime, parseTelegramCurrencyPair, parseTelegramProductDetails, parseTelegramProjectSpecs, parseTelegramPurchaseDetails, paymentCurrencyActions, productNameSkipActions, roSaleFollowUpActions, roSaleInstallationFeeActions, roSaleNotesActions, roSaleSpecsActions, roSaleStockActions, verifyTelegramWebhook } from "./telegram";

describe("حماية Webhook تيليجرام", () => {
  it("يرفض الطلب عندما لا يكون الرمز السري مضبوطاً", () => {
    expect(verifyTelegramWebhook(undefined)).toBe(false);
  });
  it("يقبل جهة الاتصال الشخصية ذات الرقم الإداري المعتمد فقط", () => {
    const approved = ["0991197397", "0994995996"];
    expect(isApprovedPersonalAdminContact("42", { user_id: "42", phone_number: "+963991197397" }, approved)).toBe(true);
    expect(isApprovedPersonalAdminContact("42", { user_id: "24", phone_number: "0991197397" }, approved)).toBe(false);
    expect(isApprovedPersonalAdminContact("42", { user_id: "42", phone_number: "0990000000" }, approved)).toBe(false);
    expect(isApprovedTelegramAdminId("123456789", ["123456789"])).toBe(true);
    expect(isApprovedTelegramAdminId("123456789", ["987654321"])).toBe(false);
    expect(canManageTelegramAdmins(true)).toBe(true);
    expect(canManageTelegramAdmins(false)).toBe(false);
  });
  it("يعرض قائمة يومية واضحة بأزرار رمزية ومسار صيانة مرتبط بالزبون", () => {
    const labels = MENU.inline_keyboard?.flat().map(item => item.text) ?? [];
    expect(labels).toContain("👤 زبون جديد");
    expect(labels).toContain("🔧 صيانة سريعة");
    expect(labels).toContain("💳 تسجيل دفعة");
    expect(labels).toContain("📜 فواتير زبون");
    expect(labels).toContain("➕ موعد جديد");
    expect(labels).toContain("📥 استلام شراء");
    expect(labels).toContain("💸 تسجيل مصروف");
    expect(labels).toContain("➕ مشروع صناعي");
    expect(labels).toContain("➕ صنف جديد");
    expect(labels).toContain("📊 تقرير تشغيلي");
    expect(labels).toEqual(expect.arrayContaining(["👤 زبون جديد", "🔎 بحث عن زبون", "🔧 صيانة سريعة", "📅 المواعيد", "💰 الحسابات", "💳 تسجيل دفعة", "📜 فواتير زبون", "🏭 المشاريع", "💧 حالة فلتر RO", "🔔 فحص التنبيهات"]));
    expect(labels).toContain("💧 حالة فلتر RO");
    expect(labels).toContain("⚠️ أجهزة RO تحتاج متابعة");
    // Mini-app and dashboard buttons are only present when their URLs are configured
    // via TELEGRAM_MINI_APP_URL / TELEGRAM_FULL_DASHBOARD_URL env vars. The default
    // MENU constant is built without env vars set, so those two buttons are absent.
    expect(customerActions(17).inline_keyboard?.flat().find(item => item.text === "🔧 صيانة فلتر")?.callback_data).toBe("maintenance.customer.17");
    expect(customerActions(17).inline_keyboard?.flat().find(item => item.text === "🆕 بيع / تركيب فلتر RO")?.callback_data).toBe("customer.sell.17");
    expect(customerActions(17, "https://wa.me/963933123456").inline_keyboard?.flat().find(item => item.text === "💬 فتح واتساب بالقالب")?.url).toContain("wa.me");
    expect(paymentCurrencyActions().inline_keyboard?.[0]?.map(item => item.callback_data)).toEqual(["payment.currency.USD", "payment.currency.SYP"]);
  });
  it("يعرض لوحة صيانة كاملة بعد فتح المسودة بدلاً من رسالة إرشادية فقط", () => {
    const labels = maintenanceActions().inline_keyboard?.flat().map(item => item.text) ?? [];
    expect(labels).toContain("💵 أجور معاينة / إصلاح");
    expect(labels).toContain("🧰 إضافة قطعة");
    expect(labels).toContain("🧾 ملخص الفاتورة");
    expect(labels).toContain("✅ اعتماد نهائي");
  });
  it("يفصل الفاتورة عن القائمة العامة ويعرض نتائج بحث الزبون كاختيارات قصيرة", () => {
    const invoiceButtons = invoiceDetailActions(17).inline_keyboard?.flat() ?? [];
    expect(invoiceButtons).toEqual([{ text: "⬅️ العودة إلى فواتير الزبون", callback_data: "invoices.customer.17" }]);
    const resultButtons = customerSearchResultActions([{ id: 17, name: "محمد زغبي", phoneNormalized: "0991197397" }, { id: 18, name: "محمد علي", phoneNormalized: "0991999999" }]).inline_keyboard?.flat() ?? [];
    expect(resultButtons.map(item => item.callback_data)).toEqual(expect.arrayContaining(["customer.select.17", "customer.select.18"]));
    expect(resultButtons.map(item => item.text)).not.toContain("📊 ملخص اليوم");
  });
  it("يوفر أزرار موقع وصورة وفاتورة ورقية اختيارية مع تخطي مستقل", () => {
    const rows = optionalMaintenanceMediaActions().keyboard ?? [];
    expect(rows.flat().find(item => item.text === "📍 تحديد موقع الزيارة")?.request_location).toBe(true);
    expect(rows.flat().map(item => item.text)).toEqual(expect.arrayContaining(["⏭ تخطي الموقع", "📷 صورة الفلتر", "📄 فاتورة ورقية", "⏭ تخطي المرفقات"]));
  });
  it("يتيح بيع RO بمتابعة زمنية ومواصفات مختصرة اختيارية", () => {
    const actions = roSaleFollowUpActions().inline_keyboard?.flat() ?? [];
    expect(actions.map(item => item.callback_data)).toEqual(expect.arrayContaining(["sale.ro.followup.1", "sale.ro.followup.3", "sale.ro.followup.6", "sale.ro.followup.12", "sale.ro.followup.0"]));
    expect(parseRoSaleSpecs("فلتر مطبخ | Aqua | 6 مراحل | 75 | RO-1")).toEqual({ displayName: "فلتر مطبخ", brand: "Aqua", model: "6 مراحل", capacityGpd: 75, serialNumber: "RO-1" });
    expect(parseRoSaleSpecs("تخطي")).toEqual({ displayName: "تخطي", brand: undefined, model: undefined, capacityGpd: undefined, serialNumber: undefined });
    expect(roSaleSpecsActions().inline_keyboard?.flat().find(item => item.text === "⏭ تخطي المواصفات")?.callback_data).toBe("sale.ro.specs.skip");
    expect(roSaleNotesActions().keyboard?.flat().map(item => item.text)).toContain("⏭ تخطي الوصف الفني");
    expect(roSaleStockActions().inline_keyboard?.flat().map(item => item.callback_data)).toEqual(expect.arrayContaining(["sale.ro.stock.search", "sale.ro.stock.manual"]));
    expect(parseTelegramCurrencyPair("85 | 1250000")).toEqual({ usd: 85, syp: 1250000 });
    expect(parseTelegramCurrencyPair("⏭ تركيب مجاني — 0 | 0")).toEqual({ usd: 0, syp: 0 });
    expect(parseTelegramCurrencyPair("-1 | 0")).toBeNull();
    expect(roSaleInstallationFeeActions().keyboard?.flat().map(item => item.text)).toContain("⏭ تركيب مجاني — 0 | 0");
  });
  it("يتحقق من تاريخ الموعد ووقته ويوفر تخطي وصف الموعد", () => {
    expect(parseTelegramAppointmentDateTime("2026-09-15 10:30")?.toISOString()).toContain("2026-09-15T");
    expect(parseTelegramAppointmentDateTime("2026-02-30")).toBeNull();
    expect(appointmentDescriptionActions().keyboard?.flat().find(item => item.text === "⏭ بدون وصف")).toBeTruthy();
  });
  it("يتحقق من كمية استلام الشراء وتكاليفه المنفصلة بالعملتين", () => {
    expect(parseTelegramPurchaseDetails("5 | 18.5 | 250000")).toEqual({ quantity: 5, unitCostUsd: 18.5, unitCostSyp: 250000 });
    expect(parseTelegramPurchaseDetails("0 | 18 | 0")).toBeNull();
    expect(parseTelegramPurchaseDetails("2 | -1 | 0")).toBeNull();
  });
  it("يفصل عملة المصروف ويتيح تخطي فئته ووصفه", () => {
    expect(expenseCurrencyActions().inline_keyboard?.flat().map(item => item.callback_data)).toEqual(expect.arrayContaining(["expense.currency.USD", "expense.currency.SYP"]));
    expect(expenseCategorySkipActions().keyboard?.flat().map(item => item.text)).toEqual(["⏭ بند مخصص"]);
    expect(expenseDescriptionSkipActions().keyboard?.flat().map(item => item.text)).toEqual(["⏭ بدون وصف"]);
  });
  it("يحلل مواصفات وعرض مشروع صناعي من دون دمج العملات", () => {
    expect(parseTelegramProjectSpecs("بئر | 2000 | 10 | 4500 | 60000000")).toEqual({ waterSource: "بئر", targetOutputPerHour: 2000, operatingHoursPerDay: 10, quotedUsd: 4500, quotedSyp: 60000000 });
    expect(parseTelegramProjectSpecs(" | | | | ")).toEqual({ waterSource: undefined, targetOutputPerHour: undefined, operatingHoursPerDay: undefined, quotedUsd: undefined, quotedSyp: undefined });
    expect(parseTelegramProjectSpecs("بئر | -2 | 10 | 0 | 0")).toBeNull();
  });
  it("ينشئ بيانات صنف بأسعار مستقلة أو يرفض القيم غير الصالحة", () => {
    expect(productNameSkipActions().keyboard?.flat().map(item => item.text)).toEqual(["⏭ تخطي الاسم"]);
    expect(parseTelegramProductDetails("25 | 350000 | 18 | 250000 | 6")).toEqual({ salePriceUsd: 25, salePriceSyp: 350000, purchaseCostUsd: 18, purchaseCostSyp: 250000, replacementMonths: 6 });
    expect(parseTelegramProductDetails("25 | 0 | 18 | 0 | 1.5")).toBeNull();
  });
  it("ينسق ملخص العمل والمساعدة باللغة العربية دون خلط العملات", () => {
    const summary = formatDashboardMessage({ todayMaintenance: 2, upcomingVisits: 3, lowStock: ["x"], debts: { usd: "12", syp: "250000" } });
    expect(summary).toContain("🔧 صيانة اليوم: *2*");
    expect(summary).toContain("*$12*");
    expect(summary).toContain("*250000 ل.س*");
    expect(formatHelpMessage()).toContain("/cancel");
    expect(formatHelpMessage()).toContain("/filter رقم_الهاتف أو RO-XXXX");
    expect(formatHelpMessage()).toContain("/critical");
    expect(formatHelpMessage()).toContain("💳 *دفعة:*");
    expect(formatHelpMessage()).toContain("📅 *موعد:*");
    expect(formatHelpMessage()).toContain("📦 *مخزون:*");
    expect(formatHelpMessage()).toContain("🔒 *إعدادات حساسة:*");
    expect(formatHelpMessage()).toContain("بيع/تركيب RO");
    expect(formatHelpMessage()).toContain("استلام شراء");
    expect(formatHelpMessage()).toContain("💸 *مصروف:*");
    expect(formatHelpMessage()).toContain("صنف جديد");
    expect(formatHelpMessage()).toContain("🏭 *مشروع صناعي:*");
    expect(formatHelpMessage()).toContain("لا يدمج النظام الدولار والليرة");
  });
  it("يبقي تسليم تنبيهات RO متاحاً للمهمة اليومية من دون تشغيله في الاختبار", () => {
    expect(typeof deliverPendingOperationalAlerts).toBe("function");
  });
  it("يصنف موقع الصيانة والصورة وPDF ويرفض أي مستند غير مسموح", () => {
    expect(classifyTelegramMaintenanceAttachment({ location: { latitude: 33.5, longitude: 36.3 } })).toBe("location");
    expect(classifyTelegramMaintenanceAttachment({ photo: [{ file_id: "photo_1" }] })).toBe("photo");
    expect(classifyTelegramMaintenanceAttachment({ document: { file_id: "doc_1", mime_type: "application/pdf" } })).toBe("pdf");
    expect(classifyTelegramMaintenanceAttachment({ document: { file_id: "doc_2", mime_type: "application/zip" } })).toBe("unsupported");
  });
});
