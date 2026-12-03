import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { firebaseStorage, isFirebaseConfigured } from '../firebase/firebaseConfig';

export interface UploadEvidenceParams {
  localUri: string;
  orderId: string;
  userId?: string;
}

const uriToBlob = (uri: string): Promise<Blob> => {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => {
      resolve(xhr.response as Blob);
    };
    xhr.onerror = () => {
      reject(new Error('No se pudo leer el archivo local de imagen para subirlo a Firebase Storage.'));
    };
    xhr.responseType = 'blob';
    xhr.open('GET', uri, true);
    xhr.send(null);
  });
};

export class FirebaseStorageService {
  static isEnabled(): boolean {
    return Boolean(isFirebaseConfigured && firebaseStorage);
  }

  /**
   * Sube la imagen local (comprobante o evidencia) a Firebase Storage bajo una ruta
   * determinística por pedido y devuelve la URL pública de descarga.
   */
  static async uploadOrderEvidence({
    localUri,
    orderId,
    userId,
  }: UploadEvidenceParams): Promise<string> {
    if (!firebaseStorage || !isFirebaseConfigured) {
      throw new Error('Firebase Storage no está configurado.');
    }

    const safeUserFolder = (userId || 'shared').replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeOrderId = orderId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const storagePath = `evidences/${safeUserFolder}/${safeOrderId}.jpg`;
    const storageRef = ref(firebaseStorage, storagePath);

    let blob: Blob | null = null;
    try {
      blob = await uriToBlob(localUri);
      await uploadBytes(storageRef, blob, {
        contentType: 'image/jpeg',
        customMetadata: {
          orderId,
          userId: safeUserFolder,
          uploadedAt: new Date().toISOString(),
        },
      });
      const downloadUrl = await getDownloadURL(storageRef);
      return downloadUrl;
    } finally {
      if (blob && typeof (blob as any).close === 'function') {
        (blob as any).close();
      }
    }
  }
}
