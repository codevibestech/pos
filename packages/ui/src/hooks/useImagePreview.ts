import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "../store/toastStore.ts";
import { DEFAULT_IMAGE_PREVIEW_POLICY, previewImageIssue, type PreviewImagePolicy } from '@pos/contracts';

/** Browser image reads are abortable so discarded drafts cannot update later. */
export function useImagePreview(policy: PreviewImagePolicy = DEFAULT_IMAGE_PREVIEW_POLICY) {
  const readerRef = useRef<FileReader | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = useCallback(() => {
    const reader = readerRef.current;
    readerRef.current = null;
    reader?.abort();
    setPending(false);
    setError(null);
  }, []);
  useEffect(() => () => { readerRef.current?.abort(); readerRef.current = null; }, []);
  const read = (file: File | undefined, onPreview: (value: string) => void) => {
    if (!file) return;
    cancel();
    const issue = previewImageIssue(file, policy);
    if (issue) {
      setError(issue);
      toast.error(issue);
      return;
    }
    const reader = new FileReader();
    readerRef.current = reader;
    setPending(true);
    reader.onload = () => {
      if (readerRef.current !== reader) return;
      const finish = () => {
        if (readerRef.current !== reader) return;
        readerRef.current = null;
        setPending(false);
        onPreview(String(reader.result));
      };
      if (!policy.minWidth && !policy.minHeight) { finish(); return; }
      const image = new Image();
      image.onload = () => {
        if (readerRef.current !== reader) return;
        const dimensionsIssue = previewImageIssue({ type: file.type, size: file.size, width: image.naturalWidth, height: image.naturalHeight }, policy);
        if (dimensionsIssue) { readerRef.current = null; setPending(false); setError(dimensionsIssue); toast.error(dimensionsIssue); return; }
        finish();
      };
      image.onerror = () => {
        if (readerRef.current !== reader) return;
        readerRef.current = null; setPending(false); setError('This image could not be decoded. Choose another PNG or JPEG.'); toast.error('This image could not be decoded. Choose another PNG or JPEG.');
      };
      image.src = String(reader.result);
    };
    reader.onerror = () => {
      if (readerRef.current !== reader) return;
      readerRef.current = null;
      setPending(false);
      setError('Could not read this image. Please try again.');
      toast.error("Could not read this image. Please try again.");
    };
    reader.readAsDataURL(file);
  };
  return { read, cancel, pending, error };
}
