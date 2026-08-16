export async function submitPhotoByConnectivity<T extends Record<string, unknown>>(isOnline: boolean, payload: T, queue: (payload: T) => Promise<unknown>, upload: (payload: T) => void) {
  if (!isOnline) { await queue(payload); return "queued" as const; }
  upload(payload); return "uploaded" as const;
}
