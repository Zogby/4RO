import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyTelegramMiniInitData } from "./telegramMini";

function signedInitData(token: string, authDate = 1_726_700_000) {
  const params = new URLSearchParams({ auth_date: String(authDate), query_id: "AAH", user: JSON.stringify({ id: 123456789, first_name: "Owner" }) });
  const dataCheckString = Array.from(params.entries()).sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => `${key}=${value}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  params.set("hash", createHmac("sha256", secret).update(dataCheckString).digest("hex"));
  return params.toString();
}

describe("مصادقة Telegram Mini App", () => {
  it("تقبل بيانات صالحة ضمن العمر المسموح", () => {
    expect(verifyTelegramMiniInitData(signedInitData("token"), "token", 1_726_700_100)?.id).toBe("123456789");
  });
  it("ترفض تغيير البيانات أو انتهاء عمرها", () => {
    expect(verifyTelegramMiniInitData(`${signedInitData("token")}&start_param=evil`, "token", 1_726_700_100)).toBeNull();
    expect(verifyTelegramMiniInitData(signedInitData("token", 1_726_600_000), "token", 1_726_700_100)).toBeNull();
  });
});
