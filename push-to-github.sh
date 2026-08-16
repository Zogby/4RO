#!/usr/bin/env bash
# =====================================================================
# سكربت رفع المشروع إلى GitHub
# المستودع: https://github.com/Zogby/4RO
# =====================================================================
# المتطلبات:
#   1. Git مثبت على جهازك (https://git-scm.com/downloads)
#   2. حساب GitHub وحق الوصول للمستودع Zogby/4RO
#   3. مفتاح SSH أو Personal Access Token (PAT) للمصادقة
#
# كيفية تشغيل السكربت:
#   cd ro-filter-management
#   bash push-to-github.sh
# =====================================================================

set -e  # توقف عند أول خطأ

REMOTE_URL="https://github.com/Zogby/4RO.git"
BRANCH="main"

echo "============================================"
echo "  رفع المشروع إلى GitHub"
echo "  المستودع: $REMOTE_URL"
echo "============================================"
echo ""

# التحقق من وجود Git
if ! command -v git &> /dev/null; then
  echo "❌ خطأ: Git غير مثبت. ثبته من: https://git-scm.com/downloads"
  exit 1
fi

# التحقق من وجود مجلد .git
if [ ! -d ".git" ]; then
  echo "📦 تهيئة مستودع Git..."
  git init -b $BRANCH
  git config user.email "zogby@local"
  git config user.name "Zogby"
fi

# إضافة جميع الملفات
echo "📁 إضافة جميع الملفات..."
git add .

# عرض عدد الملفات المضافة
FILE_COUNT=$(git status --short | wc -l | tr -d ' ')
echo "   ✓ تم تجهيز $FILE_COUNT ملف"

# التحقق من وجود تغييرات للالتزام
if git diff --cached --quiet; then
  echo "ℹ️  لا توجد تغييرات جديدة للالتزام"
else
  echo "📝 إنشاء commit..."
  git commit -m "Initial commit: self-hosted RO filter management system

- Arabic RTL business management app for RO water filter shops
- Stack: React 19 + Vite + Express + tRPC + Drizzle ORM + MySQL
- Self-hosted email+password auth (no external OAuth provider)
- Local filesystem storage (no cloud dependencies)
- Telegram bot with full admin flow
- Customer portal with phone-only authentication
- Offline-first PWA with IndexedDB sync queue
- Daily cron via shared secret
- 112 tests passing"
  echo "   ✓ تم إنشاء commit"
fi

# ربط المستودع البعيد
echo "🔗 ربط المستودع البعيد..."
if git remote get-url origin &> /dev/null; then
  git remote set-url origin $REMOTE_URL
else
  git remote add origin $REMOTE_URL
fi
echo "   ✓ تم الربط بـ $REMOTE_URL"

# الرفع
echo ""
echo "🚀 رفع الكود إلى GitHub..."
echo "   قد يطلب منك Git اسم المستخدم وكلمة المرور."
echo "   استخدم اسم مستخدم GitHub و Personal Access Token (PAT) ككلمة مرور."
echo "   لإنشاء PAT: https://github.com/settings/tokens/new?scopes=repo"
echo ""
git push -u origin $BRANCH --force || {
  echo ""
  echo "❌ فشل الرفع. الأسباب الشائعة:"
  echo "   1. المستودع غير موجود أو ليس لديك صلاحية — أنشئه على:"
  echo "      https://github.com/new"
  echo "      الاسم: 4RO | Visibility: Private (مستحسن)"
  echo ""
  echo "   2. المصادقة فشلت — استخدم Personal Access Token بدل كلمة المرور"
  echo ""
  echo "   3. المستودع غير فارغ — جرّب:"
  echo "      git push -u origin $BRANCH --force"
  exit 1
}

echo ""
echo "============================================"
echo "  ✅ تم الرفع بنجاح!"
echo "============================================"
echo ""
echo "رابط المستودع:"
echo "  https://github.com/Zogby/4RO"
echo ""
echo "رابط الملفات:"
echo "  https://github.com/Zogby/4RO/tree/main"
echo ""
echo "الخطوة التالية: النشر على Render.com"
echo "  اتبع التعليمات في DEPLOY_RENDER.md"
