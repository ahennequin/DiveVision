import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

/**
 * On the web: files dropped anywhere on the page go to `onFiles`, and `dragging` is true while
 * files are being dragged over it (ticket C12, UX-03). Does nothing on a phone. While `enabled`
 * is false (a limit is reached, a batch is running) dropped files are ignored, but the browser is
 * still kept from opening them in place of the app.
 */
export function useFileDrop(onFiles: (files: File[]) => void, enabled: boolean): boolean {
  const [dragging, setDragging] = useState(false);
  const handler = useRef(onFiles);
  const active = useRef(enabled);
  useEffect(() => {
    handler.current = onFiles;
    active.current = enabled;
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    // dragenter/dragleave also fire for every child element; count them to know when the
    // pointer really leaves the page.
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth += 1;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (active.current && files.length > 0) handler.current(files);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
      depth = 0;
      setDragging(false);
    };
  }, []);

  return enabled && dragging;
}
