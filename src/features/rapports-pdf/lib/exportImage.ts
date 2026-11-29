// src/features/rapports-pdf/lib/exportImage.ts
import { toBlob } from 'html-to-image';

// Capture un élément en PNG (netteté x2).
export async function elementVersPng(node: HTMLElement): Promise<Blob> {
  // Attend le chargement des polices (Nunito) avant la capture.
  if (document.fonts?.ready) await document.fonts.ready;
  const blob = await toBlob(node, {
    pixelRatio: 2,
    cacheBust: true,
    backgroundColor: '#f4f4f5',
  });
  if (!blob) throw new Error("Impossible de générer l'image.");
  return blob;
}

export function telechargerBlob(blob: Blob, nomFichier: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomFichier;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Partage natif (WhatsApp sur mobile) ; à défaut, téléchargement.
// Renvoie 'partage' ou 'telechargement'.
export async function partagerImage(
  blob: Blob,
  nomFichier: string,
  titre: string
): Promise<'partage' | 'telechargement'> {
  const fichier = new File([blob], nomFichier, { type: 'image/png' });
  if (navigator.canShare?.({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier], title: titre });
      return 'partage';
    } catch (err) {
      // L'utilisateur a fermé la fenêtre de partage : rien à faire.
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'partage';
      }
    }
  }
  telechargerBlob(blob, nomFichier);
  return 'telechargement';
}