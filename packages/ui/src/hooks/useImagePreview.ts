import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "../store/toastStore.ts";

/** Browser image reads are abortable so discarded drafts cannot update later. */
export function useImagePreview() {
  const readerRef = useRef<FileReader | null>(null);
  const [pending, setPending] = useState(false);
  const cancel = useCallback(() => {
    const reader = readerRef.current;
    readerRef.current = null;
    reader?.abort();
    setPending(false);
  }, []);
  useEffect(() => () => { readerRef.current?.abort(); readerRef.current = null; }, []);
  const read = (file: File | undefined, onPreview: (value: string) => void) => {
    if (!file) return;
    cancel();
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      toast.error("Choose a PNG, JPG or WebP image under 2 MB.");
      return;
    }
    const reader = new FileReader();
    readerRef.current = reader;
    setPending(true);
    reader.onload = () => {
      if (readerRef.current !== reader) return;
      readerRef.current = null;
      setPending(false);
      onPreview(String(reader.result));
    };
    reader.onerror = () => {
      if (readerRef.current !== reader) return;
      readerRef.current = null;
      setPending(false);
      toast.error("Could not read this image. Please try again.");
    };
    reader.readAsDataURL(file);
  };
  return { read, cancel, pending };
}
