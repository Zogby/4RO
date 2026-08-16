import { Button } from "@/components/ui/button";
import { compressImage } from "@/lib/imageCompression";
import { enqueueOfflineOperation } from "@/lib/offlineQueue";
import { submitPhotoByConnectivity } from "@/lib/photoSync";
import { trpc } from "@/lib/trpc";
import { Camera, Loader2 } from "lucide-react";
import { ChangeEvent } from "react";
import { toast } from "sonner";

export default function PhotoUploader({ entityType, entityExternalId }: { entityType: string; entityExternalId: string }) {
  const utils = trpc.useUtils();
  const upload = trpc.files.upload.useMutation({ onSuccess() { toast.success("تم حفظ الصورة الخاصة"); utils.files.list.invalidate({ entityType, entityExternalId }); }, onError(error) { toast.error(error.message); } });
  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = ""; if (!file) return;
    try {
      const image = await compressImage(file); const payload = { entityType, entityExternalId, ...image };
      const outcome = await submitPhotoByConnectivity(navigator.onLine, payload, nextPayload => enqueueOfflineOperation("file.upload", nextPayload), nextPayload => upload.mutate(nextPayload));
      if (outcome === "queued") toast.success("ضُغطت الصورة وحُفظت محلياً للرفع عند عودة الاتصال.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "تعذر تجهيز الصورة"); }
  };
  return <label><input className="hidden" type="file" accept="image/*" capture="environment" onChange={handleFile} /><Button type="button" variant="outline" asChild disabled={upload.isPending}><span>{upload.isPending ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Camera className="ml-2 h-4 w-4" />}إضافة صورة</span></Button></label>;
}
