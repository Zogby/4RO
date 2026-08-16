import { trpc } from "@/lib/trpc";
import { ImageIcon, Loader2 } from "lucide-react";

export default function PrivatePhotoGallery({ entityType, entityExternalId }: { entityType: string; entityExternalId: string }) {
  const files = trpc.files.list.useQuery({ entityType, entityExternalId });
  if (files.isLoading) return <Loader2 className="h-4 w-4 animate-spin text-white/80" />;
  const images = files.data?.filter(file => file.mimeType.startsWith("image/")) ?? [];
  if (!images.length) return null;
  return <details className="w-full rounded-lg border border-white/30 bg-white/10 px-3 py-2 text-sm"><summary className="cursor-pointer font-semibold"><ImageIcon className="ml-1 inline h-4 w-4" />صور محفوظة ({images.length})</summary><div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">{images.map(file => <a key={file.externalId} href={file.url} target="_blank" rel="noreferrer" className="overflow-hidden rounded-md border border-white/40 bg-white"><img src={file.url} alt={file.originalName} className="h-20 w-full object-cover" loading="lazy" /></a>)}</div></details>;
}
