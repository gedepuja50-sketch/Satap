// Layanan file: unggah/unduh dokumen, foto, dan video ke server, plus utilitas gambar/PDF di sisi klien

import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface StoredMediaFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  blob: Blob;
  createdAt: string;
}

// File disimpan di server (folder uploads + metadata SQL). Nama fungsi dipertahankan agar halaman tidak berubah.
export async function saveMediaFile(file: File | Blob, customName?: string, _customId?: string): Promise<StoredMediaFile> {
  const name = customName || (file instanceof File ? file.name : 'lampiran');
  const mimeType = file.type || 'application/octet-stream';
  let res: Response;
  try {
    res = await fetch('/api/files', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'satap',
        'Content-Type': mimeType,
        'X-File-Name': encodeURIComponent(name),
      },
      body: file,
    });
  } catch {
    throw new Error('Tidak dapat terhubung ke server untuk mengunggah file.');
  }
  if (!res.ok) {
    const msg = await res.json().then((j) => j.error).catch(() => '');
    throw new Error(msg || `Gagal mengunggah file (${res.status}).`);
  }
  const meta = (await res.json()) as {id: string; name: string; mimeType: string; size: number};
  return {...meta, blob: file, createdAt: new Date().toISOString()};
}

export async function getMediaFile(id: string): Promise<StoredMediaFile | null> {
  if (!id) return null;
  const res = await fetch(`/api/files/${encodeURIComponent(id)}`, {credentials: 'same-origin'});
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Gagal memuat file (${res.status}).`);
  const blob = await res.blob();
  const disp = res.headers.get('Content-Disposition') || '';
  const m = /filename\*=UTF-8''([^;]+)/i.exec(disp);
  return {
    id,
    name: m ? decodeURIComponent(m[1]) : 'lampiran',
    mimeType: res.headers.get('Content-Type') || blob.type || 'application/octet-stream',
    size: blob.size,
    blob,
    createdAt: new Date().toISOString(),
  };
}

export async function deleteMediaFile(id: string): Promise<void> {
  if (!id) return;
  const res = await fetch(`/api/files/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: {'X-Requested-With': 'satap'},
  });
  if (!res.ok && res.status !== 404) throw new Error(`Gagal menghapus file (${res.status}).`);
}

// Konversi File/Blob ke DataURL kecil (mis. foto profil atau logo)
export function fileToDataUrl(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.readAsDataURL(file);
  });
}

// Kompres gambar sebelum disimpan ke localStorage agar kuota tetap aman
export function compressImageToDataUrl(file: File, maxDimension = 640, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(e.target?.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(mime, quality));
      };
      img.onerror = () => reject(new Error('Berkas gambar tidak valid.'));
      img.src = String(e.target?.result || '');
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.readAsDataURL(file);
  });
}

// Crop & format pas foto siswa menjadi rasio tepat 3x4 (default 300x400 px)
export function cropImageTo3x4DataUrl(
  file: File,
  targetWidth = 300,
  targetHeight = 400,
  quality = 0.88
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(e.target?.result || ''));
          return;
        }
        // Latar putih untuk gambar PNG transparan
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetWidth, targetHeight);

        const targetRatio = targetWidth / targetHeight; // 0.75 (3:4)
        const srcRatio = img.width / img.height;
        let sx = 0;
        let sy = 0;
        let sWidth = img.width;
        let sHeight = img.height;

        if (srcRatio > targetRatio) {
          // Gambar lebih lebar dari 3:4 -> pangkas kiri/kanan secara simetris
          sWidth = img.height * targetRatio;
          sx = (img.width - sWidth) / 2;
        } else if (srcRatio < targetRatio) {
          // Gambar lebih tinggi dari 3:4 -> pangkas atas/bawah (sedikit bias atas untuk wajah)
          sHeight = img.width / targetRatio;
          sy = Math.max(0, (img.height - sHeight) * 0.25);
        }

        ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, targetWidth, targetHeight);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Berkas foto tidak valid.'));
      img.src = String(e.target?.result || '');
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas foto.'));
    reader.readAsDataURL(file);
  });
}

// Render halaman pertama file PDF menjadi DataURL gambar agar bisa dipratinjau & digabung ke 1 kertas PDF
export async function renderPdfFirstPageToDataUrl(fileOrBlob: Blob, maxWidth = 960): Promise<string> {
  const arrayBuffer = await fileOrBlob.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({data: new Uint8Array(arrayBuffer)});
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(1);
  const baseViewport = page.getViewport({scale: 1});
  const scale = Math.min(2.2, Math.max(1.2, maxWidth / Math.max(1, baseViewport.width)));
  const viewport = page.getViewport({scale});

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal menyiapkan kanvas pratinjau PDF.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({canvasContext: ctx, viewport, canvas}).promise;
  return canvas.toDataURL('image/jpeg', 0.9);
}
