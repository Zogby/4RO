import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, LogIn, ShieldCheck, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";

type Status = { bootstrapNeeded: boolean; dbAvailable: boolean } | null;

export default function LoginPage() {
  const [, setLocation] = useLocation();
  const [status, setStatus] = useState<Status>(null);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/status", { credentials: "include" })
      .then(r => r.json())
      .then(data => {
        if (cancelled) return;
        setStatus(data);
        if (data.bootstrapNeeded) setMode("register");
      })
      .catch(() => {
        if (!cancelled) setStatus({ bootstrapNeeded: false, dbAvailable: false });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const body = mode === "login" ? { email, password } : { name, email, password };
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      const data = await resp.json();
      if (!resp.ok) {
        toast.error(data?.error || "فشل تسجيل الدخول");
        setLoading(false);
        return;
      }
      toast.success(mode === "login" ? "تم تسجيل الدخول" : "تم إنشاء حساب المالك");
      // Redirect to ?next= or /
      const params = new URLSearchParams(window.location.search);
      const next = params.get("next") || "/";
      setLocation(next);
      // Force a full reload so the new cookie takes effect everywhere.
      setTimeout(() => {
        window.location.href = next;
      }, 50);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "خطأ في الاتصال");
      setLoading(false);
    }
  };

  if (!status) {
    return (
      <div className="min-h-screen flex items-center justify-center" dir="rtl">
        <Loader2 className="h-8 w-8 animate-spin text-sky-600" />
      </div>
    );
  }

  if (!status.dbAvailable) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4" dir="rtl">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>قاعدة البيانات غير متاحة</CardTitle>
            <CardDescription>تعذر الاتصال بقاعدة البيانات. تأكد من ضبط DATABASE_URL في بيئة الخادم.</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const isRegister = mode === "register";
  const showBootstrapHint = status.bootstrapNeeded && !isRegister;

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gradient-to-br from-sky-50 via-white to-emerald-50 p-4" dir="rtl">
      <Card className="w-full max-w-md shadow-xl border-0 bg-white/95 backdrop-blur">
        <CardHeader className="space-y-2 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sky-100">
            {isRegister ? <UserPlus className="h-7 w-7 text-sky-700" /> : <LogIn className="h-7 w-7 text-sky-700" />}
          </div>
          <CardTitle className="text-2xl">{isRegister ? "إنشاء حساب المالك" : "تسجيل الدخول"}</CardTitle>
          <CardDescription>
            {isRegister
              ? "أول تسجيل دخول — ستحصل على صلاحيات المالك الكاملة"
              : "ادخل بياناتك للوصول إلى لوحة الإدارة"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {showBootstrapHint && (
            <div className="mb-4 rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900 flex gap-2">
              <ShieldCheck className="h-5 w-5 flex-shrink-0" />
              <span>لا يوجد حساب مالك بعد — يجب إنشاؤه أول مرة. اضغط «إنشاء حساب المالك».</span>
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegister && (
              <div className="space-y-1.5">
                <Label htmlFor="name">الاسم</Label>
                <Input id="name" value={name} onChange={e => setName(e.target.value)} required maxLength={200} autoComplete="name" />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">البريد الإلكتروني</Label>
              <Input id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} required maxLength={320} autoComplete="email" dir="ltr" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">كلمة المرور</Label>
              <Input id="password" type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={6} maxLength={256} autoComplete={isRegister ? "new-password" : "current-password"} dir="ltr" />
              {isRegister && <p className="text-xs text-muted-foreground">6 أحرف على الأقل</p>}
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin ml-2" /> : null}
              {isRegister ? "إنشاء الحساب" : "دخول"}
            </Button>
          </form>
          {!status.bootstrapNeeded && (
            <p className="mt-4 text-center text-sm text-muted-foreground">
              {isRegister ? "لديك حساب بالفعل؟ " : "نسيت كلمة المرور؟ تواصل مع المسؤول. "}
              <button
                type="button"
                className="text-sky-700 hover:underline font-medium"
                onClick={() => setMode(isRegister ? "login" : "register")}
              >
                {isRegister ? "تسجيل الدخول" : ""}
              </button>
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
