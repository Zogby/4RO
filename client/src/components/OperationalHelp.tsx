import { operationalHelpText, type OperationalHelpTopic } from "@/lib/operationalHelp";

export function OperationalHelp({ topic }: { topic: OperationalHelpTopic }) {
  return <aside className="rounded-xl border border-sky-100 bg-sky-50/70 px-4 py-3 text-sm text-sky-950" aria-label="مساعدة تشغيلية"><p className="font-bold">مساعدة سريعة</p><p className="mt-1 leading-6">{operationalHelpText[topic]}</p></aside>;
}
