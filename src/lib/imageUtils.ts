/**
 * Image compression utility for uploading documents, receipts, and avatars
 * Ensures images fit well within the Firestore 1MB document size limit
 */
export function compressImage(
  file: File,
  maxWidth = 800,
  maxHeight = 800,
  quality = 0.6
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (readerEvent) => {
      const dataUrl = readerEvent.target?.result as string;
      if (!dataUrl) {
        resolve('');
        return;
      }

      // If it's not an image (e.g. PDF), reject cleanly if too large for Firestore doc limits
      if (!file.type.startsWith('image/')) {
        if (dataUrl.length > 260000) {
          reject(new Error('Non-image file is too large. Please upload a JPG, PNG, or WEBP image screenshot.'));
          return;
        }
        resolve(dataUrl);
        return;
      }

      const img = new Image();
      img.onload = () => {
        const encodeAt = (targetMaxW: number, targetMaxH: number, q: number): string => {
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > targetMaxW) {
              height = Math.round((height * targetMaxW) / width);
              width = targetMaxW;
            }
          } else {
            if (height > targetMaxH) {
              width = Math.round((width * targetMaxH) / height);
              height = targetMaxH;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);

          const ctx = canvas.getContext('2d');
          if (!ctx) return '';

          // Fill white background for transparent PNGs converted to JPEG
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL('image/jpeg', q);
        };

        const steps: Array<[number, number, number]> = [
          [maxWidth, maxHeight, quality],
          [Math.min(maxWidth, 640), Math.min(maxHeight, 640), Math.min(quality, 0.45)],
          [560, 560, 0.35],
          [400, 400, 0.25],
          [320, 320, 0.2]
        ];

        let compressed = '';
        for (const [w, h, q] of steps) {
          const attempt = encodeAt(w, h, q);
          if (!attempt) break;
          compressed = attempt;
          if (compressed.length <= 180000) {
            break;
          }
        }

        if (compressed) {
          resolve(compressed);
        } else if (dataUrl.length <= 250000) {
          resolve(dataUrl);
        } else {
          reject(new Error('Unable to compress image sufficiently. Please select a smaller screenshot.'));
        }
      };

      img.onerror = () => {
        if (dataUrl.length <= 250000) {
          resolve(dataUrl);
        } else {
          reject(new Error('Unsupported or unreadable image format. Please use JPG or PNG.'));
        }
      };

      img.src = dataUrl;
    };

    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

