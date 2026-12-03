import NetInfo from '@react-native-community/netinfo';
import { sqliteOrderRepository } from '../repositories/SQLiteOrderRepository';
import { FirestoreOrderService } from './firestoreOrderService';
import { FirebaseStorageService } from './firebaseStorageService';
import { isFirebaseConfigured } from '../firebase/firebaseConfig';

export interface SyncExecutionOptions {
  userId?: string;
  role?: string;
  pullFromCloud?: boolean;
}

export interface SyncExecutionResult {
  skipped: boolean;
  reason?: string;
  syncedCount: number;
  deletedCount: number;
  pulledCount: number;
  failedCount: number;
  errors: string[];
  timestamp: string;
}

class OrderSyncService {
  private isRunning = false;

  public getIsRunning(): boolean {
    return this.isRunning;
  }

  /**
   * Sincroniza la cola local pendiente en SQLite hacia Firebase Storage + Firestore.
   * Incluye bloqueo contra ejecuciones simultáneas y garantiza cero duplicados
   * al reutilizar el mismo ID de documento de SQLite en Firestore.
   */
  public async syncPendingOrders(
    options?: SyncExecutionOptions
  ): Promise<SyncExecutionResult> {
    const timestamp = new Date().toISOString();

    if (this.isRunning) {
      return {
        skipped: true,
        reason: 'Sincronización ya en progreso.',
        syncedCount: 0,
        deletedCount: 0,
        pulledCount: 0,
        failedCount: 0,
        errors: [],
        timestamp,
      };
    }

    if (!isFirebaseConfigured || !FirestoreOrderService.isEnabled()) {
      return {
        skipped: true,
        reason: 'Credenciales de Firebase no configuradas en variables de entorno.',
        syncedCount: 0,
        deletedCount: 0,
        pulledCount: 0,
        failedCount: 0,
        errors: [],
        timestamp,
      };
    }

    const netState = await NetInfo.fetch();
    const hasNetwork = Boolean(
      netState.isConnected && netState.isInternetReachable !== false
    );

    if (!hasNetwork) {
      return {
        skipped: true,
        reason: 'Sin conexión a internet disponible.',
        syncedCount: 0,
        deletedCount: 0,
        pulledCount: 0,
        failedCount: 0,
        errors: [],
        timestamp,
      };
    }

    this.isRunning = true;
    let syncedCount = 0;
    let deletedCount = 0;
    let pulledCount = 0;
    let failedCount = 0;
    const errors: string[] = [];

    try {
      // 1. Procesar eliminaciones pendientes registradas offline (restringido a ADMIN)
      if (options?.role === 'ADMIN') {
        const pendingDeletions = await sqliteOrderRepository.getPendingDeletions();
        for (const orderId of pendingDeletions) {
          try {
            await FirestoreOrderService.deleteOrderFromCloud(orderId);
            await sqliteOrderRepository.removePendingDeletion(orderId);
            deletedCount += 1;
          } catch (err: any) {
            failedCount += 1;
            errors.push(`Error eliminando ${orderId} en nube: ${err?.message || 'desconocido'}`);
          }
        }
      }

      // 2. Subir únicamente pedidos no sincronizados permitidos para el usuario activo
      const allUnsyncedOrders = await sqliteOrderRepository.getUnsyncedOrders();
      const unsyncedOrders =
        options?.role === 'CLIENT' && options?.userId
          ? allUnsyncedOrders.filter(
              (ord) => !ord.userId || ord.userId === options.userId
            )
          : allUnsyncedOrders;

      for (const order of unsyncedOrders) {
        try {
          await sqliteOrderRepository.markOrderSyncStatus(order.id, 'SYNCING');

          let finalEvidenceUrl = order.evidenceUrl;

          // Subir evidencia fotográfica bajo la carpeta del UID autenticado; no bloquea Firestore
          if (
            order.evidenceUri &&
            !order.evidenceUrl &&
            FirebaseStorageService.isEnabled()
          ) {
            try {
              finalEvidenceUrl = await FirebaseStorageService.uploadOrderEvidence({
                localUri: order.evidenceUri,
                orderId: order.id,
                userId: options?.userId || order.userId,
              });
            } catch (storageErr: any) {
              console.warn(
                `Storage no disponible para ${order.orderCode}; sincronizando pedido sin URL remota:`,
                storageErr?.message
              );
            }
          }

          // Enviar a Firestore utilizando el mismo order.id (evita duplicados)
          await FirestoreOrderService.upsertOrder({
            ...order,
            userId: order.userId || options?.userId,
            evidenceUrl: finalEvidenceUrl,
            synced: true,
            syncStatus: 'SYNCED',
          });

          // Marcar como sincronizado en SQLite solo tras confirmación de Firestore
          await sqliteOrderRepository.markOrderAsSynced(order.id, finalEvidenceUrl);
          syncedCount += 1;
        } catch (err: any) {
          const msg = err?.message || 'Error al sincronizar pedido con la nube.';
          await sqliteOrderRepository.markOrderSyncStatus(order.id, 'ERROR', msg);
          failedCount += 1;
          errors.push(`${order.orderCode}: ${msg}`);
        }
      }

      // 3. Descargar y fusionar registros desde Firestore sin sobrescribir cambios locales pendientes
      if (options?.pullFromCloud && options?.userId) {
        try {
          const cloudOrders = await FirestoreOrderService.fetchOrdersForUser(
            options.userId,
            options.role
          );
          if (cloudOrders.length > 0) {
            await sqliteOrderRepository.upsertCloudOrders(cloudOrders);
            pulledCount = cloudOrders.length;
          }
        } catch (err: any) {
          errors.push(`Lectura desde nube: ${err?.message || 'sin acceso a Firestore'}`);
        }
      }
    } finally {
      this.isRunning = false;
    }

    return {
      skipped: false,
      syncedCount,
      deletedCount,
      pulledCount,
      failedCount,
      errors,
      timestamp: new Date().toISOString(),
    };
  }
}

export const orderSyncService = new OrderSyncService();
