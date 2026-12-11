/**
 * Compresión de fotos en el cliente antes de guardarlas (localStorage) o subirlas (S3).
 * Las funciones puras (validación, tamaño destino, formato de bytes) no tocan el DOM;
 * compressImage sí usa Canvas y debe llamarse solo en el navegador.
 */

export const MAX_SIDE_PX = 1024;
export const JPEG_QUALITY = 0.72;
/** Límite de entrada antes de comprimir (fotos de celular grandes). */
export const MAX_INPUT_BYTES = 25 * 1024 * 1024;

export const ACCEPTED_IMAGE_MIME = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/heic',
  'image/heif',
] as const;

export type ImageErrorCode =
  | 'TIPO_NO_VALIDO'
  | 'ARCHIVO_VACIO'
  | 'ARCHIVO_DEMASIADO_GRANDE'
  | 'LECTURA_FALLIDA'
  | 'DECODIFICACION_FALLIDA'
  | 'CANVAS_NO_DISPONIBLE';

const ERROR_MESSAGES: Readonly<Record<ImageErrorCode, string>> = {
  TIPO_NO_VALIDO: 'El archivo no es una imagen compatible (JPG, PNG, WebP).',
  ARCHIVO_VACIO: 'El archivo está vacío.',
  ARCHIVO_DEMASIADO_GRANDE: 'La imagen supera 25 MB.',
  LECTURA_FALLIDA: 'No se pudo leer el archivo. Intenta elegirlo otra vez.',
  DECODIFICACION_FALLIDA: 'El navegador no pudo abrir esta imagen. Prueba con otra foto o formato JPG.',
  CANVAS_NO_DISPONIBLE: 'Este navegador no permite comprimir imágenes.',
};

export class ImageProcessingError extends Error {
  readonly code: ImageErrorCode;

  constructor(code: ImageErrorCode, cause?: unknown) {
    super(ERROR_MESSAGES[code], cause === undefined ? undefined : { cause });
    this.name = 'ImageProcessingError';
    this.code = code;
  }
}

export interface FileLike {
  type: string;
  size: number;
}

export type ImageValidation = { ok: true } | { ok: false; error: ImageProcessingError };

export function validateImageFile(file: FileLike): ImageValidation {
  const mime = file.type.toLowerCase();
  if (!mime.startsWith('image/') || !(ACCEPTED_IMAGE_MIME as readonly string[]).includes(mime)) {
    return { ok: false, error: new ImageProcessingError('TIPO_NO_VALIDO') };
  }
  if (file.size === 0) return { ok: false, error: new ImageProcessingError('ARCHIVO_VACIO') };
  if (file.size > MAX_INPUT_BYTES) return { ok: false, error: new ImageProcessingError('ARCHIVO_DEMASIADO_GRANDE') };
  return { ok: true };
}

/** Tamaño destino que conserva la proporción con el lado mayor ≤ maxSide. Nunca agranda. */
export function computeTargetSize(width: number, height: number, maxSide: number = MAX_SIDE_PX): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Bytes aproximados que ocupa una Data URL base64. */
export function dataUrlByteSize(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  const payload = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  if (!dataUrl.slice(0, comma).includes(';base64')) return payload.length;
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  return Math.floor((payload.length * 3) / 4) - padding;
}

export interface CompressedImage {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  mimeType: 'image/jpeg';
}

export interface CompressOptions {
  maxSide?: number;
  quality?: number;
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new ImageProcessingError('LECTURA_FALLIDA'));
    };
    reader.onerror = () => reject(new ImageProcessingError('LECTURA_FALLIDA', reader.error));
    reader.readAsDataURL(blob);
  });
}

type DecodedImage = { source: CanvasImageSource; width: number; height: number; release: () => void };

async function decodeImage(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch {
      // Algunos navegadores no decodifican ciertos formatos con createImageBitmap: se prueba con <img>.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw new ImageProcessingError('DECODIFICACION_FALLIDA', error);
  }
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new ImageProcessingError('CANVAS_NO_DISPONIBLE'))),
      'image/jpeg',
      quality,
    );
  });
}

/**
 * Valida, redimensiona (lado mayor ≤ 1024 px) y recodifica a JPEG ~0.72.
 * Lanza ImageProcessingError con un código y mensaje listos para mostrar.
 */
export async function compressImage(file: File, options: CompressOptions = {}): Promise<CompressedImage> {
  const validation = validateImageFile(file);
  if (!validation.ok) throw validation.error;

  const decoded = await decodeImage(file);
  try {
    const target = computeTargetSize(decoded.width, decoded.height, options.maxSide ?? MAX_SIDE_PX);
    if (target.width === 0) throw new ImageProcessingError('DECODIFICACION_FALLIDA');
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ImageProcessingError('CANVAS_NO_DISPONIBLE');
    // Fondo oscuro para PNG con transparencia (JPEG no tiene canal alfa).
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.drawImage(decoded.source, 0, 0, target.width, target.height);
    const blob = await canvasToJpeg(canvas, options.quality ?? JPEG_QUALITY);
    const dataUrl = await readAsDataUrl(blob);
    return {
      blob,
      dataUrl,
      width: target.width,
      height: target.height,
      originalBytes: file.size,
      compressedBytes: blob.size,
      mimeType: 'image/jpeg',
    };
  } finally {
    decoded.release();
  }
}

/** Bytes crudos para subir a S3 o enviar a Bedrock. */
export async function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  try {
    return new Uint8Array(await blob.arrayBuffer());
  } catch (error) {
    throw new ImageProcessingError('LECTURA_FALLIDA', error);
  }
}

/** Convierte una Data URL base64 en Blob (para reintentar una subida desde lo guardado localmente). */
export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, comma);
  const mime = /data:([^;]+)/.exec(header)?.[1] ?? 'application/octet-stream';
  const payload = dataUrl.slice(comma + 1);
  if (!header.includes(';base64')) return new Blob([decodeURIComponent(payload)], { type: mime });
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
