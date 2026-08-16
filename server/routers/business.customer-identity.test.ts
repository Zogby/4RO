import { describe, expect, it } from "vitest";
import { customerIdentityInputSchema } from "./business";

describe("عقد هوية الزبون", () => {
  it("يقبل الاسم ورقم الهاتف فقط كحد أدنى لمسار إنشاء الزبون", () => {
    expect(customerIdentityInputSchema.parse({ name: "أحمد محمد", phone: "0991197397" })).toEqual({ name: "أحمد محمد", phone: "0991197397" });
  });

  it("يرفض غياب أي من الحقلين الإلزاميين", () => {
    expect(customerIdentityInputSchema.safeParse({ name: "أحمد" }).success).toBe(false);
    expect(customerIdentityInputSchema.safeParse({ phone: "0991197397" }).success).toBe(false);
  });
});
