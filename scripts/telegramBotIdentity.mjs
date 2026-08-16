const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) throw new Error("TELEGRAM_BOT_TOKEN غير متاح");
const response = await fetch(`https://api.telegram.org/bot${token}/getMe`);
const result = await response.json();
if (!result.ok || !result.result?.username) throw new Error(result.description || "تعذر قراءة هوية البوت");
console.log(`@${result.result.username}`);
