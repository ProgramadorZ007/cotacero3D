/**
 * Copiar y compartir con respaldos para contextos sin HTTPS o navegadores antiguos.
 */

export function buildWhatsAppUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function copyWithTextarea(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  textarea.style.pointerEvents = 'none';
  document.body.appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, text.length);
  let ok: boolean;
  try {
    // execCommand está obsoleto, pero es el único respaldo sin HTTPS.
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return ok;
}

/** Copia al portapapeles. Devuelve true si funcionó. Nunca lanza. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && globalThis.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Permiso denegado: se intenta el respaldo.
    }
  }
  return copyWithTextarea(text);
}

export type ShareOutcome = 'compartido' | 'cancelado' | 'whatsapp' | 'error';

/** Web Share API; si no existe o falla, abre WhatsApp con el texto. */
export async function shareText(text: string, title = 'Alerta COER Chiclayo'): Promise<ShareOutcome> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'compartido';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelado';
    }
  }
  if (typeof window === 'undefined') return 'error';
  // Con noopener, window.open devuelve null aunque la pestaña se abra.
  window.open(buildWhatsAppUrl(text), '_blank', 'noopener,noreferrer');
  return 'whatsapp';
}
