# دليل النشر على Render.com

هذا الدليل يشرح كيفية تشغيل المشروع أون لاين على Render.com مع قاعدة بيانات MySQL و بوت تيليجرام.

## المتطلبات

1. **حساب GitHub** — لرفع المستودع.
2. **حساب Render.com** — مجاني يعمل، لكن يفضل خطة Starter ($7/شهر) لتشغيل مستمر.
3. **توكن بوت تيليجرام** — من @BotFather.
4. **معرف تيليجرام الرقمي الخاص بك** — من @userinfobot (اختياري لكن مفيد).

---

## الخطوة 1: رفع المشروع إلى GitHub

1. أنشئ مستودعاً جديداً على GitHub (خاص، ليس عام).
2. ادفع المشروع:

```bash
cd ro-filter-management
git init
git add .
git commit -m "Self-hosted: email+password auth, local file storage, Render-ready"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/ro-filter-management.git
git push -u origin main
```

> مهم: تحقق من `.gitignore` يتجاهل `.env`, `node_modules/`, `dist/`, `data/`. هذه موجودة افتراضياً.

---

## الخطوة 2: إنشاء Blueprint على Render

1. ادخل إلى https://dashboard.render.com
2. اضغط **New +** → **Blueprint**
3. اختر مستودع GitHub الذي رفعته.
4. Render سيكتشف `render.yaml` ويعرض الخدمات الثلاث:
   - `ro-filter-db` (MySQL)
   - `ro-filter-web` (Node.js web service)
   - `ro-filter-cron` (daily cron)

5. اضغط **Apply** وانتظر إنشاء الخدمات.

---

## الخطوة 3: ضبط متغيرات البيئة (Environment Variables)

في صفحة `ro-filter-web` على Render، اذهب إلى **Environment** وأدخل القيم التالية:

| المتغير | القيمة | كيفية الحصول عليها |
|---------|--------|-------------------|
| `JWT_SECRET` | سداسي عشوائي 96 حرفاً | شغّل محلياً: `openssl rand -hex 48` |
| `TELEGRAM_BOT_TOKEN` | التوكن من BotFather | من رسالة BotFather عند إنشاء البوت |
| `TELEGRAM_WEBHOOK_SECRET` | سداسي عشوائي 64 حرفاً | `openssl rand -hex 32` |
| `TELEGRAM_DEFAULT_ADMIN_ID` | معرف تيليجرام الرقمي | من @userinfobot (اختياري) |
| `CRON_SECRET` | سداسي عشوائي 64 حرفاً | `openssl rand -hex 32` (نفسه في cron service) |

 Render سيملأ تلقائياً:
- `DATABASE_URL` (من خدمة ro-filter-db)
- `NODE_ENV=production`
- `PORT` (تلقائي)
- `TELEGRAM_MINI_APP_URL`, `TELEGRAM_FULL_DASHBOARD_URL` (من render.yaml)

في صفحة `ro-filter-cron` على Render، أدخل نفس قيمة `CRON_SECRET` من `ro-filter-web`.

---

## الخطوة 4: ضبط قرص التخزين (Persistent Disk)

في `ro-filter-web`:
1. اذهب إلى **Settings** → **Disks**
2. تأكد أن قرص `ro-filter-uploads` موجود على `/var/data` بحجم 1GB (أو أكثر).
3. هذا القرص يحفظ الصور والشعارات والنسخ الاحتياطية عبر `STORAGE_DIR=/var/data/uploads`.

> بدون هذا القرص، ستفقد الملفات المرفوعة عند كل إعادة نشر.

---

## الخطوة 5: النشر الأول (Manual Deploy)

1. في `ro-filter-web` اضغط **Manual Deploy** → **Deploy latest commit**.
2. انتظر اكتمال البناء (3-5 دقائق).
3. سجل دخولك إلى: `https://ro-filter-web.onrender.com/login`
   - أول تسجيل سيُنشئ حساب المالك بصلاحية admin.

> بديل: شغّل `seed-owner.mjs` محلياً (انظر الخطوة 6).

---

## الخطوة 6: إنشاء حساب المالك (اختياري عبر CLI)

إذا لم ترد إنشاء المالك عبر واجهة الويب، استخدم السكربت:

```bash
# محلياً، بعد نسخ DATABASE_URL من Render dashboard:
DATABASE_URL='mysql://...' \
OWNER_NAME='اسم المالك' \
OWNER_EMAIL='owner@example.com' \
OWNER_PASSWORD='strong-password' \
node scripts/seed-owner.mjs
```

بعدها سجّل الدخول عبر `/login` بالبريد وكلمة المرور.

---

## الخطوة 7: تسجيل Webhook تيليجرام

بعد أول نشر ناجح، شغّل السكربت محلياً:

```bash
TELEGRAM_BOT_TOKEN='123:abc' \
TELEGRAM_WEBHOOK_SECRET='same-as-render' \
PUBLIC_URL='https://ro-filter-web.onrender.com' \
node scripts/setup-telegram-webhook.mjs
```

السكربت يقوم بـ:
- تسجيل الـ webhook على `https://ro-filter-web.onrender.com/api/telegram/webhook`
- تسجيل قائمة الأوامر (`/menu`, `/verify`, `/help`...)
- طباعة حالة الـ webhook للتحقق

---

## الخطوة 8: ربط تيليجرام بالمالك

في تيليجرام، أرسل إلى البوت:

1. `/start` — يرحب بك.
2. `/verify` — يطلب مشاركة جهة الاتصال.
3. اضغط **🔐 ربط كمسؤول** وشارك رقمك الشخصي.
4. إذا طابق الرقم `business.telegram.adminPhones` (افتراضي فارغ — أضفه من الإعدادات)، يتم الربط.

بديل: أضف معرفك الرقمي في `TELEGRAM_DEFAULT_ADMIN_ID` وسيتم ربطك تلقائياً.

---

## الخطوة 9: التحقق من التشغيل

افتح في المتصفح:
- `https://ro-filter-web.onrender.com/api/health` → `{"ok":true}`
- `https://ro-filter-web.onrender.com/api/version` → معلومات النسخة
- `https://ro-filter-web.onrender.com/login` → صفحة الدخول

في تيليجرام:
- `/menu` — قائمة الإجراءات
- `/help` — المساعدة

---

## ملاحظات مهمة

### الطبقة المجانية (Free Tier)
- **Web service**: ينام بعد 15 دقيقة من عدم النشاط. أول طلب يستغرق 30-60 ثانية لإيقاظه.
- **MySQL**: تحذف قاعدة البيانات بعد 90 يوم! استخدم خطة Starter ($7/شهر) للإنتاج الحقيقي.
- **Disk**: مجاني حتى 1GB.

### مشاكل شائعة
- **"تعذر تسجيل الدخول"**: تأكد أن `JWT_SECRET` مضبوط وأن قاعدة البيانات متصلة.
- **"500 Internal Server Error" عند الرفع**: تأكد من وجود قرص `ro-filter-uploads` على `/var/data`.
- **البوت لا يرد**: تحقق من `TELEGRAM_WEBHOOK_SECRET` متطابق في Render وفي السكربت.
- **Cookie لا يُحفظ**: Render يستخدم HTTPS افتراضياً، يجب أن يعمل. إذا أردت HTTP محلياً، الكوكيز تتحول تلقائياً لـ `sameSite=lax`.

### النسخ الاحتياطي
- شغّل يدوياً من صفحة **التقارير والنسخ الاحتياطي** بشكل دوري.
- الملفات تُحفظ في `/var/data/uploads/backups/` على القرص الدائم.
- استخدم `validateBackup` للتحقق من السلامة قبل الاستعادة.

### التحديث
- كل `git push` إلى `main` يُفعّل نشراً تلقائياً.
- لإيقاف النشر التلقائي: Settings → Auto-Deploy → Off.
