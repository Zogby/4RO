import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const root = process.cwd();
const outputPath = join(root, "FULL_ACTION_INVENTORY.ar.md");
const sourceRoots = [join(root, "client/src/pages"), join(root, "client/src/components")];

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "ui" ? [] : walk(file);
    return entry.name.endsWith(".tsx") ? [file] : [];
  });
}

function lineAt(source, position) {
  return source.slice(0, position).split("\n").length;
}

function clean(value) {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replaceAll("|", "\\|");
}

function controlRows() {
  const rows = [];
  for (const file of sourceRoots.flatMap(walk)) {
    const source = readFileSync(file, "utf8");
    const pattern = /<(Button|button)\b([\s\S]*?)>([\s\S]*?)<\/\1>/g;
    for (const match of source.matchAll(pattern)) {
      const text = clean(match[3]);
      const attributes = clean(match[2]).slice(0, 170);
      if (!text && !/onClick|onSubmit|type="submit"/.test(match[2])) continue;
      rows.push({
        file: relative(root, file),
        line: lineAt(source, match.index ?? 0),
        kind: match[1],
        text: text || "[تحكم أيقونة أو نص ديناميكي]",
        trigger: attributes || "بدون خصائص ظاهرة",
      });
    }
  }
  return rows.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

function webEvidence(file) {
  const map = {
    "client/src/pages/Home.tsx": "core.test.ts؛ لقطة سطح المكتب للوحة القيادة",
    "client/src/pages/CustomersPage.tsx": "business.customer-identity.test.ts؛ customerFlow.test.ts",
    "client/src/pages/CustomerDetailPage.tsx": "business.customer-identity.test.ts؛ business.device.test.ts؛ files.test.ts",
    "client/src/pages/MaintenancePage.tsx": "maintenanceFlow.test.ts؛ لقطة الهاتف والسطح المكتب",
    "client/src/pages/MaintenanceDetailPage.tsx": "maintenanceFlow.test.ts؛ files.test.ts",
    "client/src/pages/AppointmentsPage.tsx": "notifications.test.ts؛ لقطة الهاتف والسطح المكتب",
    "client/src/pages/InventoryPage.tsx": "inventory.test.ts؛ inventory.behavior.test.ts؛ operations.inventory.test.ts؛ لقطة الهاتف",
    "client/src/pages/FinancePage.tsx": "finance.test.ts؛ لقطة الهاتف",
    "client/src/pages/ExpensesPage.tsx": "finance.test.ts؛ لقطة الهاتف",
    "client/src/pages/ProjectsPage.tsx": "projects.test.ts؛ projects.behavior.test.ts؛ لقطة سطح المكتب",
    "client/src/pages/ProjectDetailPage.tsx": "projects.test.ts؛ projects.behavior.test.ts",
    "client/src/pages/ReportsPage.tsx": "reports.test.ts؛ reportExport.test.ts؛ backups.test.ts؛ لقطة الهاتف",
    "client/src/pages/SettingsPage.tsx": "business.settings.test.ts؛ SettingsPage.sync-conflicts.test.ts؛ لقطة الهاتف والسطح المكتب",
    "client/src/pages/CustomerPortalPage.tsx": "portal.test.ts؛ business.customer-identity.test.ts",
    "client/src/pages/TelegramMiniAppPage.tsx": "telegramMini.test.ts",
    "client/src/components/OperationalSettingsCard.tsx": "business.settings.test.ts؛ telegram.test.ts",
    "client/src/components/NotificationSettingsCard.tsx": "notifications.test.ts؛ business.settings.test.ts",
    "client/src/components/PhotoUploader.tsx": "files.test.ts؛ photoSync.test.ts",
    "client/src/components/PrivatePhotoGallery.tsx": "files.test.ts",
    "client/src/components/SyncManager.tsx": "offlineQueue.test.ts؛ syncStatus.test.ts؛ sync-owner-device.acceptance.test.ts",
  };
  return map[file] ?? "مراجعة مصدرية؛ عنصر عرض أو تنقل لا يغير بيانات";
}

function telegramRows() {
  const file = join(root, "server/telegram.ts");
  const source = readFileSync(file, "utf8");
  const rows = [];
  const patterns = [
    ["callback", /callback_data: (?:"([^"]+)"|`([^`]+)`)/g],
    ["أمر أو فرع نصي", /text\.startsWith\("([^"]+)"\)|text === "([^"]+)"/g],
    ["زر reply-keyboard", /text: "([^"]+)"/g],
    ["حالة محادثة", /setConversation\(chatId, "([^"]+)"/g],
  ];
  for (const [kind, pattern] of patterns) {
    for (const match of source.matchAll(pattern)) {
      const value = (match[1] ?? match[2] ?? "").replaceAll("|", "\\|");
      if (value) rows.push({ kind, value, line: lineAt(source, match.index ?? 0) });
    }
  }
  return rows.sort((a, b) => a.line - b.line || a.kind.localeCompare(b.kind));
}

function telegramEvidence(row) {
  const value = row.value;
  if (/^\/(verify|link|admins|admin_add|admin_remove|reset)/.test(value) || /ربط كمسؤول|جهة اتصال/.test(value)) return "telegram.admin-flow.test.ts";
  if (/maintenance\.media|صورة|فاتورة ورقية|موقعي|موقع|مرفقات/.test(value)) return "telegram.media-flow.test.ts؛ telegram.daily-flow.test.ts";
  if (/sale\.ro|customer\.|maintenance\.|invoice\.view|فواتير|تخطي/.test(value)) return "telegram.daily-flow.test.ts؛ telegram.acceptance.test.ts";
  if (/appointment|appointments|purchase|inventory|expense|payment|project/.test(value)) return "telegram.acceptance.test.ts؛ telegram.test.ts";
  if (/^\/(start|menu)/.test(value) || value === "menu") return "telegram.production.test.ts؛ telegram.test.ts";
  if (/filter|alerts/.test(value)) return "roHealth.test.ts؛ telegram.test.ts";
  if (/notifications/.test(value)) return "notifications.test.ts؛ telegram.test.ts";
  return "telegram.test.ts";
}

const controls = controlRows();
const telegram = telegramRows();
const markdown = [
  "# الفهرس المصدرّي الكامل لعناصر التحكم والمسارات",
  "",
  "> **ملف مولّد آلياً.** يولّد من `client/src/pages` و`client/src/components` (باستثناء مكتبة الواجهة الداخلية) ومن `server/telegram.ts`. لا يثبت هذا الفهرس منطق الأعمال وحده؛ تربط `ATOMIC_FUNCTIONAL_AUDIT.ar.md` كل عائلة إجراء بالاختبارات ودليل القبول.",
  "",
  `**إجمالي عناصر تحكم الويب:** ${controls.length}، **إجمالي إشارات البوت:** ${telegram.length}.`,
  "",
  "## كل عناصر تحكم الويب المستخرجة",
  "",
  "| الملف | السطر | النوع | النص المرئي المستخرج | خصائص أو مشغل مختصر | دليل القبول المباشر |",
  "|---|---:|---|---|---|---|",
  ...controls.map(row => `| \`${row.file}\` | ${row.line} | \`${row.kind}\` | ${row.text} | \`${row.trigger}\` | ${webEvidence(row.file)} |`),
  "",
  "## كل إشارات البوت المستخرجة",
  "",
  "| السطر | الصنف | القيمة أو النمط | دليل القبول المباشر |",
  "|---:|---|---|---|",
  ...telegram.map(row => `| ${row.line} | ${row.kind} | \`${row.value}\` | ${telegramEvidence(row)} |`),
  "",
  "## طريقة المراجعة",
  "",
  "راجع أي صف جديد مع `ATOMIC_FUNCTIONAL_AUDIT.ar.md`: يجب أن يحصل على سلوك متوقع ودليل اختبار أو تحقق بصري. يمنع اختبار `fullActionInventory.test.ts` تباين المصدر عن هذا الفهرس المولّد.",
  "",
].join("\n");

mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, markdown, "utf8");
console.log(`Generated ${relative(root, outputPath)} with ${controls.length} web controls and ${telegram.length} telegram entries.`);
