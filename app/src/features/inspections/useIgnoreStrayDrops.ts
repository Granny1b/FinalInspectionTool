import { useEffect } from 'react';

/**
 * A photo dropped beside a photo area would make the browser open it in place of the app. Once
 * a page with photo areas is shown (an inspection's Deviation Summary, a spot check), files
 * dropped anywhere but on a photo area are ignored; the photo areas take theirs first and prevent
 * the default themselves.
 */
export function useIgnoreStrayDrops() {
  useEffect(() => {
    const ignore = (event: DragEvent) => {
      if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', ignore);
    window.addEventListener('drop', ignore);
    return () => {
      window.removeEventListener('dragover', ignore);
      window.removeEventListener('drop', ignore);
    };
  }, []);
}
