import { describe, expect, it } from "vitest";
import { appointmentDescriptionActions, customerActions, expenseCategorySkipActions, expenseCurrencyActions, expenseDescriptionSkipActions, maintenanceActions, MENU, optionalMaintenanceMediaActions, parseRoSaleSpecs, parseTelegramAppointmentDateTime, parseTelegramProductDetails, parseTelegramProjectSpecs, parseTelegramPurchaseDetails, productNameSkipActions, roSaleFollowUpActions } from "./telegram";

const labels = (keyboard: { inline_keyboard?: Array<Array<{ text: string }>>; keyboard?: Array<Array<{ text: string }>> }) => [...(keyboard.inline_keyboard ?? []), ...(keyboard.keyboard ?? [])].flat().map(item => item.text);

describe("قبول أعمال تيليجرام اليومية", () => {
  it("يتيح كل المجالات اليومية من القائمة", () => {
    // Note: "🌐 فتح لوحة الإدارة الكاملة" only appears when TELEGRAM_FULL_DASHBOARD_URL is set.
    expect(labels(MENU)).toEqual(expect.arrayContaining([
      "👤 زبون جديد", "🔎 بحث عن زبون", "🔧 صيانة سريعة", "📅 المواعيد", "➕ موعد جديد", "📦 المخزون", "➕ صنف جديد", "📥 استلام شراء", "💰 الحسابات", "💳 تسجيل دفعة", "💸 تسجيل مصروف", "📜 فواتير زبون", "🏭 المشاريع", "➕ مشروع صناعي", "📊 تقرير تشغيلي", "💧 حالة فلتر RO", "🔔 فحص التنبيهات",
    ]));
  });

  it("يحافظ على الحقول الاختيارية وقيم USD وSYP المنفصلة في المسارات المختصرة", () => {
    expect(labels(customerActions({ id: 1, name: "زبون", phoneNormalized: "+963991111111" }))).toEqual(expect.arrayContaining(["🆕 بيع / تركيب فلتر RO", "🔧 صيانة فلتر", "✅ حفظ كزبون فقط"]));
    expect(labels(optionalMaintenanceMediaActions())).toEqual(expect.arrayContaining(["📍 تحديد موقع الزيارة", "⏭ تخطي الموقع", "📷 صورة الفلتر", "📄 فاتورة ورقية", "⏭ تخطي المرفقات"]));
    expect(labels(maintenanceActions())).toEqual(expect.arrayContaining(["💵 أجور معاينة / إصلاح", "🧰 إضافة قطعة", "✅ اعتماد نهائي"]));
    expect(labels(roSaleFollowUpActions())).toEqual(expect.arrayContaining(["🗓️ بعد شهر", "🗓️ بعد 3 أشهر", "🗓️ بعد 6 أشهر", "🗓️ بعد سنة", "⏭ بدون موعد متابعة"]));
    expect(labels(appointmentDescriptionActions())).toContain("⏭ بدون وصف");
    expect(labels(expenseCurrencyActions())).toEqual(expect.arrayContaining(["💵 دولار USD", "🇸🇾 ليرة SYP"]));
    expect(labels(expenseCategorySkipActions())).toEqual(["⏭ بند مخصص"]);
    expect(labels(expenseDescriptionSkipActions())).toEqual(["⏭ بدون وصف"]);
    expect(labels(productNameSkipActions())).toEqual(["⏭ تخطي الاسم"]);
    expect(parseRoSaleSpecs("5 مراحل | 200GPD")).toMatchObject({ displayName: "5 مراحل" });
    expect(parseTelegramAppointmentDateTime("2026-08-20 10:30")).toBeInstanceOf(Date);
    expect(parseTelegramPurchaseDetails("3 | 20 | 250000")).toEqual({ quantity: 3, unitCostUsd: 20, unitCostSyp: 250000 });
    expect(parseTelegramProductDetails("25 | 350000 | 18 | 250000 | 6")).toMatchObject({ salePriceUsd: 25, salePriceSyp: 350000, purchaseCostUsd: 18, purchaseCostSyp: 250000 });
    expect(parseTelegramProjectSpecs("بئر | 2000 | 10 | 4500 | 60000000")).toMatchObject({ waterSource: "بئر", quotedUsd: 4500, quotedSyp: 60000000 });
  });
});
