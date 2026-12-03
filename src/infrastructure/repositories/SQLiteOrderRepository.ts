import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { IOrderRepository } from '../../domain/repositories/IOrderRepository';
import { Order, OrderItem, OrderStatus, SyncStatus } from '../../domain/models/Order';
import { getDatabase, initDatabase } from '../database/sqliteClient';
import { isFirebaseConfigured } from '../firebase/firebaseConfig';
import { INITIAL_ORDERS } from '../../utils/mockData';

const WEB_FALLBACK_KEY = '@gestor_rutas_sqlite_web_fallback_v2';
const WEB_PENDING_DELETIONS_KEY = '@gestor_rutas_pending_deletions_v2';

interface OrderDbRow {
  id: string;
  clienteNombre: string;
  producto: string;
  cantidad: number;
  precio: number;
  estado: string;
  fechaRegistro: string;
  userId: string | null;
  customerId: string | null;
  orderCode: string | null;
  customerPhone: string | null;
  deliveryAddress: string | null;
  district: string | null;
  addressReference: string | null;
  category: string | null;
  priority: string | null;
  paymentMethod: string | null;
  paymentStatus: string | null;
  latitude: number | null;
  longitude: number | null;
  itemsJson: string | null;
  notes: string | null;
  scheduledTime: string | null;
  driverAssigned: string | null;
  amountPaid: number | null;
  changeDue: number | null;
  returnedContainers: number | null;
  deliveredContainers: number | null;
  deliveryNotes: string | null;
  deliveredAt: string | null;
  synced: number | null;
  syncStatus: string | null;
  evidenceUri: string | null;
  evidenceUrl: string | null;
  updatedAt: string | null;
  lastSyncError: string | null;
  rating: number | null;
}

export const toDbStatus = (status: OrderStatus | string): string => {
  switch (status) {
    case 'PENDING':
    case 'PENDIENTE':
      return 'PENDIENTE';
    case 'IN_TRANSIT':
    case 'EN_PROCESO':
      return 'EN_PROCESO';
    case 'DELIVERED':
    case 'ENTREGADO':
      return 'ENTREGADO';
    case 'CANCELLED':
    case 'CANCELADO':
      return 'CANCELADO';
    default:
      return 'PENDIENTE';
  }
};

export const fromDbStatus = (status: string): OrderStatus => {
  switch (status) {
    case 'PENDIENTE':
    case 'PENDING':
      return 'PENDING';
    case 'EN_PROCESO':
    case 'IN_TRANSIT':
      return 'IN_TRANSIT';
    case 'ENTREGADO':
    case 'DELIVERED':
      return 'DELIVERED';
    case 'CANCELADO':
    case 'CANCELLED':
      return 'CANCELLED';
    default:
      return 'PENDING';
  }
};

const normalizeSyncStatus = (status?: string | null, synced?: number | boolean | null): SyncStatus => {
  if (status === 'SYNCED' || status === 'SYNCING' || status === 'ERROR' || status === 'PENDING') {
    return status;
  }
  return synced ? 'SYNCED' : 'PENDING';
};

export class SQLiteOrderRepository implements IOrderRepository {
  private isInitialized = false;

  async init(): Promise<void> {
    if (this.isInitialized) return;

    if (Platform.OS === 'web') {
      this.isInitialized = true;
      return;
    }

    try {
      await initDatabase();
      const db = await getDatabase();
      if (db && !isFirebaseConfigured) {
        const countRow = await db.getFirstAsync<{ count: number }>(
          'SELECT COUNT(*) as count FROM orders;'
        );
        if (!countRow || countRow.count === 0) {
          await this.seedInitialOrders();
        }
      }
      this.isInitialized = true;
    } catch (error) {
      console.warn('Error inicializando SQLite, continuando con respaldo local:', error);
    }
  }

  private async seedInitialOrders(): Promise<void> {
    const db = await getDatabase();
    if (!db) return;

    for (const order of INITIAL_ORDERS) {
      await this.insertOrderIntoDb(db, {
        ...order,
        synced: false,
        syncStatus: 'PENDING',
        updatedAt: order.createdAt || new Date().toISOString(),
      });
    }
  }

  private mapOrderToRow(order: Order) {
    const items = order.items || [];
    const productName =
      items.length > 0 ? items.map((i) => i.name).join(', ') : order.category || 'Pedido Logístico';
    const totalQty = items.length > 0 ? items.reduce((acc, i) => acc + i.quantity, 0) : 1;
    const price = order.totalAmount || 0;
    const estado = toDbStatus(order.status);
    const fecha = order.createdAt || new Date().toISOString();
    const isSynced = order.synced ? 1 : 0;
    const syncStatus: SyncStatus = normalizeSyncStatus(order.syncStatus, isSynced);

    return {
      id: order.id,
      clienteNombre: order.customerName || 'Cliente General',
      producto: productName,
      cantidad: totalQty,
      precio: price,
      estado,
      fechaRegistro: fecha,
      userId: order.userId || null,
      customerId: order.customerId || null,
      orderCode: order.orderCode || order.id,
      customerPhone: order.customerPhone || '',
      deliveryAddress: order.deliveryAddress || '',
      district: order.district || 'Tacna (Cercado)',
      addressReference: order.addressReference || '',
      category: order.category || 'GENERAL',
      priority: order.priority || 'NORMAL',
      paymentMethod: order.paymentMethod || 'CASH',
      paymentStatus: order.paymentStatus || 'PENDING',
      latitude: order.latitude ?? null,
      longitude: order.longitude ?? null,
      itemsJson: JSON.stringify(items),
      notes: order.notes || '',
      scheduledTime: order.scheduledTime || '',
      driverAssigned: order.driverAssigned || '',
      amountPaid: order.amountPaid ?? null,
      changeDue: order.changeDue ?? null,
      returnedContainers: order.returnedContainers ?? null,
      deliveredContainers: order.deliveredContainers ?? null,
      deliveryNotes: order.deliveryNotes || '',
      deliveredAt: order.deliveredAt || '',
      synced: isSynced,
      syncStatus,
      evidenceUri: order.evidenceUri || null,
      evidenceUrl: order.evidenceUrl || null,
      updatedAt: order.updatedAt || new Date().toISOString(),
      lastSyncError: order.lastSyncError || null,
      rating: order.rating ?? null,
    };
  }

  private mapRowToOrder(row: OrderDbRow): Order {
    let items: OrderItem[] = [];
    if (row.itemsJson) {
      try {
        items = JSON.parse(row.itemsJson);
      } catch {
        items = [];
      }
    }

    if (items.length === 0) {
      items = [
        {
          id: `item-${row.id}`,
          name: row.producto,
          quantity: row.cantidad || 1,
          unitPrice: row.precio / (row.cantidad || 1),
          unit: 'Unidad',
        },
      ];
    }

    const isSynced = Boolean(row.synced === 1);
    const syncStatus = normalizeSyncStatus(row.syncStatus, row.synced);

    return {
      id: row.id,
      orderCode: row.orderCode || row.id,
      userId: row.userId || undefined,
      customerId: row.customerId || undefined,
      customerName: row.clienteNombre,
      customerPhone: row.customerPhone || '',
      deliveryAddress: row.deliveryAddress || '',
      district: row.district || 'Tacna (Cercado)',
      addressReference: row.addressReference || undefined,
      category: (row.category as Order['category']) || 'GENERAL',
      items,
      totalAmount: row.precio,
      paymentMethod: (row.paymentMethod as Order['paymentMethod']) || 'CASH',
      paymentStatus: (row.paymentStatus as Order['paymentStatus']) || 'PENDING',
      priority: (row.priority as Order['priority']) || 'NORMAL',
      status: fromDbStatus(row.estado),
      scheduledTime: row.scheduledTime || undefined,
      notes: row.notes || undefined,
      driverAssigned: row.driverAssigned || undefined,
      latitude: row.latitude ?? undefined,
      longitude: row.longitude ?? undefined,
      amountPaid: row.amountPaid ?? undefined,
      changeDue: row.changeDue ?? undefined,
      returnedContainers: row.returnedContainers ?? undefined,
      deliveredContainers: row.deliveredContainers ?? undefined,
      deliveryNotes: row.deliveryNotes || undefined,
      rating: row.rating ?? undefined,
      evidenceUri: row.evidenceUri || undefined,
      evidenceUrl: row.evidenceUrl || undefined,
      synced: isSynced,
      syncStatus,
      lastSyncError: row.lastSyncError || undefined,
      createdAt: row.fechaRegistro,
      updatedAt: row.updatedAt || row.fechaRegistro,
      deliveredAt: row.deliveredAt || undefined,
    };
  }

  private async insertOrderIntoDb(db: any, order: Order): Promise<void> {
    const r = this.mapOrderToRow(order);
    await db.runAsync(
      `INSERT OR REPLACE INTO orders (
        id, clienteNombre, producto, cantidad, precio, estado, fechaRegistro,
        userId, customerId, orderCode, customerPhone, deliveryAddress, district,
        addressReference, category, priority, paymentMethod, paymentStatus,
        latitude, longitude, itemsJson, notes, scheduledTime, driverAssigned,
        amountPaid, changeDue, returnedContainers, deliveredContainers,
        deliveryNotes, deliveredAt, synced, syncStatus, evidenceUri, evidenceUrl,
        updatedAt, lastSyncError, rating
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        r.id,
        r.clienteNombre,
        r.producto,
        r.cantidad,
        r.precio,
        r.estado,
        r.fechaRegistro,
        r.userId,
        r.customerId,
        r.orderCode,
        r.customerPhone,
        r.deliveryAddress,
        r.district,
        r.addressReference,
        r.category,
        r.priority,
        r.paymentMethod,
        r.paymentStatus,
        r.latitude,
        r.longitude,
        r.itemsJson,
        r.notes,
        r.scheduledTime,
        r.driverAssigned,
        r.amountPaid,
        r.changeDue,
        r.returnedContainers,
        r.deliveredContainers,
        r.deliveryNotes,
        r.deliveredAt,
        r.synced,
        r.syncStatus,
        r.evidenceUri,
        r.evidenceUrl,
        r.updatedAt,
        r.lastSyncError,
        r.rating,
      ]
    );
  }

  private async getWebOrders(): Promise<Order[]> {
    const stored = await AsyncStorage.getItem(WEB_FALLBACK_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
    if (isFirebaseConfigured) {
      return [];
    }
    const seeded = INITIAL_ORDERS.map((o) => ({
      ...o,
      synced: false,
      syncStatus: 'PENDING' as SyncStatus,
      updatedAt: o.createdAt,
    }));
    await AsyncStorage.setItem(WEB_FALLBACK_KEY, JSON.stringify(seeded));
    return seeded;
  }

  private async saveWebOrders(orders: Order[]): Promise<void> {
    await AsyncStorage.setItem(WEB_FALLBACK_KEY, JSON.stringify(orders));
  }

  async getAllOrders(): Promise<Order[]> {
    await this.init();
    const db = await getDatabase();

    if (!db) {
      return this.getWebOrders();
    }

    try {
      const rows = await db.getAllAsync<OrderDbRow>(
        'SELECT * FROM orders ORDER BY fechaRegistro DESC;'
      );
      return rows.map((r) => this.mapRowToOrder(r));
    } catch (err) {
      console.error('Error al consultar orders en SQLite:', err);
      return [];
    }
  }

  async getOrdersByUserId(userId: string): Promise<Order[]> {
    await this.init();
    const db = await getDatabase();

    if (!db) {
      const all = await this.getWebOrders();
      return all.filter((o) => o.userId === userId);
    }

    const rows = await db.getAllAsync<OrderDbRow>(
      'SELECT * FROM orders WHERE userId = ? ORDER BY fechaRegistro DESC;',
      [userId]
    );
    return rows.map((r) => this.mapRowToOrder(r));
  }

  async getOrderById(id: string): Promise<Order | null> {
    await this.init();
    const db = await getDatabase();
    if (!db) {
      const all = await this.getWebOrders();
      return all.find((o) => o.id === id) || null;
    }

    const row = await db.getFirstAsync<OrderDbRow>(
      'SELECT * FROM orders WHERE id = ?;',
      [id]
    );
    return row ? this.mapRowToOrder(row) : null;
  }

  async getUnsyncedOrders(): Promise<Order[]> {
    await this.init();
    const db = await getDatabase();

    if (!db) {
      const all = await this.getWebOrders();
      return all.filter((o) => !o.synced || o.syncStatus !== 'SYNCED');
    }

    const rows = await db.getAllAsync<OrderDbRow>(
      "SELECT * FROM orders WHERE synced = 0 OR syncStatus != 'SYNCED' ORDER BY fechaRegistro ASC;"
    );
    return rows.map((r) => this.mapRowToOrder(r));
  }

  async createOrder(order: Order): Promise<void> {
    await this.init();
    const now = new Date().toISOString();
    const normalized: Order = {
      ...order,
      synced: order.synced ?? false,
      syncStatus: order.synced ? 'SYNCED' : order.syncStatus || 'PENDING',
      updatedAt: order.updatedAt || now,
    };

    const db = await getDatabase();
    if (!db) {
      const all = await this.getWebOrders();
      const updated = [normalized, ...all.filter((o) => o.id !== normalized.id)];
      await this.saveWebOrders(updated);
      return;
    }

    await this.insertOrderIntoDb(db, normalized);
  }

  async updateOrder(order: Order): Promise<void> {
    await this.init();
    const now = new Date().toISOString();
    const normalized: Order = {
      ...order,
      synced: false,
      syncStatus: 'PENDING',
      lastSyncError: undefined,
      updatedAt: now,
    };

    const db = await getDatabase();
    if (!db) {
      const all = await this.getWebOrders();
      const updated = all.map((o) => (o.id === normalized.id ? normalized : o));
      await this.saveWebOrders(updated);
      return;
    }

    await this.insertOrderIntoDb(db, normalized);
  }

  async updateStatus(id: string, status: OrderStatus | string): Promise<void> {
    await this.init();
    const db = await getDatabase();
    const estado = toDbStatus(status);
    const isDelivered = estado === 'ENTREGADO';
    const deliveredAt = isDelivered ? new Date().toISOString() : '';
    const updatedAt = new Date().toISOString();

    if (!db) {
      const all = await this.getWebOrders();
      const updated = all.map((o) =>
        o.id === id
          ? {
              ...o,
              status: fromDbStatus(estado),
              paymentStatus: isDelivered ? ('PAID' as const) : o.paymentStatus,
              deliveredAt: deliveredAt || o.deliveredAt,
              synced: false,
              syncStatus: 'PENDING' as SyncStatus,
              lastSyncError: undefined,
              updatedAt,
            }
          : o
      );
      await this.saveWebOrders(updated);
      return;
    }

    if (isDelivered) {
      await db.runAsync(
        "UPDATE orders SET estado = ?, paymentStatus = 'PAID', deliveredAt = ?, synced = 0, syncStatus = 'PENDING', lastSyncError = NULL, updatedAt = ? WHERE id = ?;",
        [estado, deliveredAt, updatedAt, id]
      );
    } else {
      await db.runAsync(
        "UPDATE orders SET estado = ?, synced = 0, syncStatus = 'PENDING', lastSyncError = NULL, updatedAt = ? WHERE id = ?;",
        [estado, updatedAt, id]
      );
    }
  }

  async markOrderAsSynced(id: string, evidenceUrl?: string): Promise<void> {
    await this.init();
    const db = await getDatabase();
    const updatedAt = new Date().toISOString();

    if (!db) {
      const all = await this.getWebOrders();
      const updated = all.map((o) =>
        o.id === id
          ? {
              ...o,
              synced: true,
              syncStatus: 'SYNCED' as SyncStatus,
              evidenceUrl: evidenceUrl || o.evidenceUrl,
              lastSyncError: undefined,
              updatedAt,
            }
          : o
      );
      await this.saveWebOrders(updated);
      return;
    }

    if (evidenceUrl) {
      await db.runAsync(
        "UPDATE orders SET synced = 1, syncStatus = 'SYNCED', evidenceUrl = ?, lastSyncError = NULL, updatedAt = ? WHERE id = ?;",
        [evidenceUrl, updatedAt, id]
      );
    } else {
      await db.runAsync(
        "UPDATE orders SET synced = 1, syncStatus = 'SYNCED', lastSyncError = NULL, updatedAt = ? WHERE id = ?;",
        [updatedAt, id]
      );
    }
  }

  async markOrderSyncStatus(
    id: string,
    syncStatus: SyncStatus,
    errorMessage?: string
  ): Promise<void> {
    await this.init();
    const db = await getDatabase();
    const syncedVal = syncStatus === 'SYNCED' ? 1 : 0;

    if (!db) {
      const all = await this.getWebOrders();
      const updated = all.map((o) =>
        o.id === id
          ? {
              ...o,
              synced: syncedVal === 1,
              syncStatus,
              lastSyncError: errorMessage,
            }
          : o
      );
      await this.saveWebOrders(updated);
      return;
    }

    await db.runAsync(
      'UPDATE orders SET synced = ?, syncStatus = ?, lastSyncError = ? WHERE id = ?;',
      [syncedVal, syncStatus, errorMessage || null, id]
    );
  }

  async upsertCloudOrders(cloudOrders: Order[]): Promise<void> {
    await this.init();
    if (!cloudOrders.length) return;

    const db = await getDatabase();
    if (!db) {
      const localOrders = await this.getWebOrders();
      const localMap = new Map(localOrders.map((o) => [o.id, o]));
      for (const cloudOrder of cloudOrders) {
        const local = localMap.get(cloudOrder.id);
        // Preservar cambios locales aún pendientes de subir
        if (local && !local.synced) {
          continue;
        }
        localMap.set(cloudOrder.id, {
          ...cloudOrder,
          synced: true,
          syncStatus: 'SYNCED',
        });
      }
      const merged = Array.from(localMap.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      await this.saveWebOrders(merged);
      return;
    }

    for (const cloudOrder of cloudOrders) {
      const local = await this.getOrderById(cloudOrder.id);
      if (local && !local.synced) {
        continue;
      }
      await this.insertOrderIntoDb(db, {
        ...cloudOrder,
        evidenceUri: local?.evidenceUri || cloudOrder.evidenceUri,
        synced: true,
        syncStatus: 'SYNCED',
      });
    }
  }

  /**
   * Reconcilia un snapshot completo de Cloud Firestore contra SQLite:
   * - Actualiza/inserta todos los pedidos remotos sin pisar cambios locales pendientes (synced = 0).
   * - Elimina de SQLite pedidos que estaban sincronizados (synced = 1) dentro del alcance
   *   del usuario activo pero fueron borrados en Firestore desde otro dispositivo.
   */
  async reconcileCloudOrders(
    cloudOrders: Order[],
    scope?: { userId?: string; role?: string }
  ): Promise<void> {
    await this.init();
    const cloudIds = new Set(cloudOrders.map((o) => o.id));
    const db = await getDatabase();

    if (!db) {
      const localOrders = await this.getWebOrders();
      const kept = localOrders.filter((local) => {
        if (!local.synced) return true;
        if (scope?.role === 'CLIENT' && scope.userId && local.userId !== scope.userId) {
          return true;
        }
        return cloudIds.has(local.id);
      });
      await this.saveWebOrders(kept);
      if (cloudOrders.length > 0) {
        await this.upsertCloudOrders(cloudOrders);
      }
      return;
    }

    // 1. Insertar o actualizar pedidos presentes en el snapshot remoto
    if (cloudOrders.length > 0) {
      await this.upsertCloudOrders(cloudOrders);
    }

    // 2. Retirar pedidos locales ya sincronizados que desaparecieron en la nube
    const syncedRows =
      scope?.role === 'CLIENT' && scope.userId
        ? await db.getAllAsync<{ id: string }>(
            "SELECT id FROM orders WHERE synced = 1 AND syncStatus = 'SYNCED' AND userId = ?;",
            [scope.userId]
          )
        : await db.getAllAsync<{ id: string }>(
            "SELECT id FROM orders WHERE synced = 1 AND syncStatus = 'SYNCED';"
          );

    for (const row of syncedRows) {
      if (!cloudIds.has(row.id)) {
        await db.runAsync('DELETE FROM orders WHERE id = ? AND synced = 1;', [row.id]);
      }
    }
  }

  async getPendingDeletions(): Promise<string[]> {
    await this.init();
    const db = await getDatabase();
    if (!db) {
      const raw = await AsyncStorage.getItem(WEB_PENDING_DELETIONS_KEY);
      return raw ? JSON.parse(raw) : [];
    }

    const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM pending_deletions;');
    return rows.map((r) => r.id);
  }

  async removePendingDeletion(id: string): Promise<void> {
    await this.init();
    const db = await getDatabase();
    if (!db) {
      const current = await this.getPendingDeletions();
      await AsyncStorage.setItem(
        WEB_PENDING_DELETIONS_KEY,
        JSON.stringify(current.filter((item) => item !== id))
      );
      return;
    }

    await db.runAsync('DELETE FROM pending_deletions WHERE id = ?;', [id]);
  }

  async deleteOrder(id: string): Promise<void> {
    await this.init();
    const db = await getDatabase();
    const now = new Date().toISOString();

    if (!db) {
      const all = await this.getWebOrders();
      const updated = all.filter((o) => o.id !== id);
      await this.saveWebOrders(updated);
      const pending = await this.getPendingDeletions();
      if (!pending.includes(id)) {
        await AsyncStorage.setItem(WEB_PENDING_DELETIONS_KEY, JSON.stringify([...pending, id]));
      }
      return;
    }

    await db.runAsync('DELETE FROM orders WHERE id = ?;', [id]);
    await db.runAsync(
      'INSERT OR REPLACE INTO pending_deletions (id, deletedAt) VALUES (?, ?);',
      [id, now]
    );
  }

  async clearSyncedOrders(): Promise<void> {
    await this.init();
    const db = await getDatabase();

    if (!db) {
      const all = await this.getWebOrders();
      const unsyncedOnly = all.filter((o) => !o.synced || o.syncStatus !== 'SYNCED');
      await this.saveWebOrders(unsyncedOnly);
      return;
    }

    await db.runAsync("DELETE FROM orders WHERE synced = 1 AND syncStatus = 'SYNCED';");
  }

  async clearAllOrders(): Promise<void> {
    await this.init();
    const db = await getDatabase();

    if (!db) {
      await AsyncStorage.removeItem(WEB_FALLBACK_KEY);
      await AsyncStorage.removeItem(WEB_PENDING_DELETIONS_KEY);
      return;
    }

    await db.runAsync('DELETE FROM orders;');
    await db.runAsync('DELETE FROM pending_deletions;');
  }
}

export const sqliteOrderRepository = new SQLiteOrderRepository();
