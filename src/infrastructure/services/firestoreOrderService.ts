import {
  collection,
  doc,
  setDoc,
  getDocs,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  QueryDocumentSnapshot,
  DocumentData,
} from 'firebase/firestore';
import { firestoreDb, isFirebaseConfigured } from '../firebase/firebaseConfig';
import { Order } from '../../domain/models/Order';

const ORDERS_COLLECTION = 'orders';

const mapDocToOrder = (docSnap: QueryDocumentSnapshot<DocumentData>): Order => {
  const data = docSnap.data();
  return {
    id: docSnap.id,
    orderCode: data.orderCode || docSnap.id,
    userId: data.userId || undefined,
    customerId: data.customerId || undefined,
    customerName: data.customerName || 'Cliente',
    customerPhone: data.customerPhone || '',
    deliveryAddress: data.deliveryAddress || '',
    district: data.district || 'Tacna (Cercado)',
    addressReference: data.addressReference || undefined,
    category: data.category || 'GENERAL',
    items: Array.isArray(data.items) ? data.items : [],
    totalAmount: Number(data.totalAmount) || 0,
    paymentMethod: data.paymentMethod || 'CASH',
    paymentStatus: data.paymentStatus || 'PENDING',
    priority: data.priority || 'NORMAL',
    status: data.status || 'PENDING',
    scheduledTime: data.scheduledTime || undefined,
    notes: data.notes || undefined,
    driverAssigned: data.driverAssigned || undefined,
    latitude: typeof data.latitude === 'number' ? data.latitude : undefined,
    longitude: typeof data.longitude === 'number' ? data.longitude : undefined,
    amountPaid: typeof data.amountPaid === 'number' ? data.amountPaid : undefined,
    changeDue: typeof data.changeDue === 'number' ? data.changeDue : undefined,
    returnedContainers:
      typeof data.returnedContainers === 'number' ? data.returnedContainers : undefined,
    deliveredContainers:
      typeof data.deliveredContainers === 'number' ? data.deliveredContainers : undefined,
    deliveryNotes: data.deliveryNotes || undefined,
    evidenceUrl: data.evidenceUrl || undefined,
    synced: true,
    syncStatus: 'SYNCED',
    createdAt: data.createdAt || new Date().toISOString(),
    updatedAt: data.updatedAt || data.createdAt || new Date().toISOString(),
    deliveredAt: data.deliveredAt || undefined,
  };
};

const stripUndefined = (obj: Record<string, any>): Record<string, any> => {
  const result: Record<string, any> = {};
  Object.keys(obj).forEach((key) => {
    if (obj[key] !== undefined) {
      result[key] = obj[key];
    }
  });
  return result;
};

export class FirestoreOrderService {
  static isEnabled(): boolean {
    return Boolean(isFirebaseConfigured && firestoreDb);
  }

  /**
   * Inserta o actualiza el pedido en Firestore usando el mismo ID de SQLite
   * como clave de documento para garantizar idempotencia y cero duplicados.
   */
  static async upsertOrder(order: Order): Promise<void> {
    if (!firestoreDb || !isFirebaseConfigured) {
      throw new Error('Cloud Firestore no está configurado.');
    }

    const orderRef = doc(firestoreDb, ORDERS_COLLECTION, order.id);
    const payload = stripUndefined({
      id: order.id,
      orderCode: order.orderCode,
      userId: order.userId || null,
      customerId: order.customerId || null,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      deliveryAddress: order.deliveryAddress,
      district: order.district,
      addressReference: order.addressReference || null,
      category: order.category,
      items: order.items,
      totalAmount: order.totalAmount,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      priority: order.priority,
      status: order.status,
      scheduledTime: order.scheduledTime || null,
      notes: order.notes || null,
      driverAssigned: order.driverAssigned || null,
      latitude: order.latitude ?? null,
      longitude: order.longitude ?? null,
      amountPaid: order.amountPaid ?? null,
      changeDue: order.changeDue ?? null,
      returnedContainers: order.returnedContainers ?? null,
      deliveredContainers: order.deliveredContainers ?? null,
      deliveryNotes: order.deliveryNotes || null,
      evidenceUrl: order.evidenceUrl || null,
      synced: true,
      syncStatus: 'SYNCED',
      createdAt: order.createdAt,
      updatedAt: new Date().toISOString(),
      deliveredAt: order.deliveredAt || null,
    });

    await setDoc(orderRef, payload, { merge: true });
  }

  /**
   * Recupera pedidos desde Firestore filtrados por usuario autenticado o
   * colección completa según el rol operativo.
   */
  static async fetchOrdersForUser(userId?: string, role?: string): Promise<Order[]> {
    if (!firestoreDb || !isFirebaseConfigured) {
      return [];
    }

    const colRef = collection(firestoreDb, ORDERS_COLLECTION);
    let q;

    if (role === 'CLIENT' && userId) {
      q = query(colRef, where('userId', '==', userId));
    } else {
      q = query(colRef, orderBy('createdAt', 'desc'));
    }

    const snapshot = await getDocs(q);
    const orders: Order[] = [];

    snapshot.forEach((docSnap) => {
      orders.push(mapDocToOrder(docSnap));
    });

    return orders.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  /**
   * Suscripción en tiempo real a Cloud Firestore según rol y UID.
   */
  static subscribeOrdersForUser(
    userId: string,
    role: string | undefined,
    onOrders: (orders: Order[]) => void,
    onError?: (error: Error) => void
  ): () => void {
    if (!firestoreDb || !isFirebaseConfigured) {
      return () => {};
    }

    const colRef = collection(firestoreDb, ORDERS_COLLECTION);
    const q =
      role === 'CLIENT'
        ? query(colRef, where('userId', '==', userId))
        : query(colRef, orderBy('createdAt', 'desc'));

    return onSnapshot(
      q,
      (snapshot) => {
        const list: Order[] = [];
        snapshot.forEach((docSnap) => {
          list.push(mapDocToOrder(docSnap));
        });
        list.sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        onOrders(list);
      },
      (err) => {
        if (onError) onError(err);
      }
    );
  }

  static async deleteOrderFromCloud(orderId: string): Promise<void> {
    if (!firestoreDb || !isFirebaseConfigured) return;
    const orderRef = doc(firestoreDb, ORDERS_COLLECTION, orderId);
    await deleteDoc(orderRef);
  }
}
