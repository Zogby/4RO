import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

Object.assign(globalThis, { React });

vi.mock("@/lib/trpc", () => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false });
  const query = (data?: unknown) => ({ data, isLoading: false, refetch: vi.fn() });
  return {
    trpc: {
      useUtils: () => ({ business: { settings: { get: { invalidate: vi.fn() } }, dashboard: { summary: { invalidate: vi.fn() }, roHealthList: { invalidate: vi.fn() } } } }),
      business: { settings: { get: { useQuery: () => query() }, update: { useMutation: mutation } }, },
      files: { upload: { useMutation: mutation } },
      telegram: { status: { useQuery: () => query({ configured: true, webhookReady: true, linked: true }) }, pairing: { useMutation: mutation }, unlinkCurrentOwner: { useMutation: mutation } },
      offlineSync: { conflicts: { useQuery: () => query([{ operationId: "550e8400-e29b-41d4-a716-446655440001", entityType: "file.upload", createdAt: new Date("2026-08-15T00:00:00Z"), attempts: 2, conflictData: { message: "الصورة المؤجلة تحتاج قرار المالك" } }]) }, resolveConflict: { useMutation: mutation } },
    },
  };
});

vi.mock("@/components/OperationalSettingsCard", () => ({ default: () => null }));
vi.mock("@/lib/imageCompression", () => ({ compressImage: vi.fn() }));

import SettingsPage from "./SettingsPage";

describe("واجهة قبول تعارضات المزامنة للمالك", () => {
  it("تعرض تعارض الصورة المؤجلة وسببه الآمن وزري فتح أو إغلاق موثق", () => {
    const html = renderToStaticMarkup(React.createElement(SettingsPage));
    expect(html).toContain("مراجعة تعارضات المزامنة");
    expect(html).toContain("الصورة المؤجلة تحتاج قرار المالك");
    expect(html).toContain("فتح للمحاولة");
    expect(html).toContain("إغلاق موثق");
    expect(html).toContain("لا تُحذف أي عملية تلقائياً");
  });
});
