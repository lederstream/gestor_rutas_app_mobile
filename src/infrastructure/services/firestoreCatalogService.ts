import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  onSnapshot,
  query,
  where,
  QueryDocumentSnapshot,
  DocumentData,
} from 'firebase/firestore';
import { firestoreDb, isFirebaseConfigured } from '../firebase/firebaseConfig';
import { Product } from '../../domain/models/Product';
import { Customer } from '../../domain/models/Customer';
import { UserAccount } from '../../domain/models/User';

const PRODUCTS_COLLECTION = 'products';
const CUSTOMERS_COLLECTION = 'customers';
const DRIVERS_COLLECTION = 'drivers';
const SETTINGS_COLLECTION = 'settings';
const DISTRICTS_DOC_ID = 'districts';

const stripUndefined = (obj: Record<string, any>): Record<string, any> => {
  const clean: Record<string, any> = {};
  Object.keys(obj).forEach((key) => {
    if (obj[key] !== undefined) {
      clean[key] = obj[key];
    }
  });
  return clean;
};

const mapDocToProduct = (docSnap: QueryDocumentSnapshot<DocumentData>): Product => {
  const data = docSnap.data();
  return {
    id: docSnap.id,
    name: data.name || 'Producto',
    price: Number(data.price) || 0,
    unit: data.unit || 'Unidad',
    category: data.category || 'GENERAL',
    weightKg: typeof data.weightKg === 'number' ? data.weightKg : undefined,
    isReturnable: typeof data.isReturnable === 'boolean' ? data.isReturnable : undefined,
    description: data.description || undefined,
    code: data.code || undefined,
    createdAt: data.createdAt || new Date().toISOString(),
  };
};

const mapDocToCustomer = (docSnap: QueryDocumentSnapshot<DocumentData>): Customer => {
  const data = docSnap.data();
  return {
    id: docSnap.id,
    name: data.name || 'Cliente',
    phone: data.phone || '',
    deliveryAddress: data.deliveryAddress || '',
    district: data.district || 'Tacna (Cercado)',
    addressReference: data.addressReference || undefined,
    latitude: typeof data.latitude === 'number' ? data.latitude : undefined,
    longitude: typeof data.longitude === 'number' ? data.longitude : undefined,
    notes: data.notes || undefined,
    customerType: data.customerType || undefined,
    createdAt: data.createdAt || new Date().toISOString(),
  };
};

export class FirestoreCatalogService {
  static isEnabled(): boolean {
    return Boolean(isFirebaseConfigured && firestoreDb);
  }

  // ==================== PRODUCTOS ====================

  static subscribeProducts(
    onData: (products: Product[]) => void,
    onEmpty?: () => void
  ): () => void {
    if (!firestoreDb || !isFirebaseConfigured) return () => {};
    const colRef = collection(firestoreDb, PRODUCTS_COLLECTION);
    return onSnapshot(
      colRef,
      (snapshot) => {
        if (snapshot.empty) {
          onEmpty?.();
          return;
        }
        const items: Product[] = [];
        snapshot.forEach((docSnap) => items.push(mapDocToProduct(docSnap)));
        items.sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        onData(items);
      },
      (err) => {
        console.warn('Suscripción de productos pausada:', err?.message);
      }
    );
  }

  static async upsertProduct(product: Product): Promise<void> {
    if (!firestoreDb || !isFirebaseConfigured) return;
    const ref = doc(firestoreDb, PRODUCTS_COLLECTION, product.id);
    await setDoc(
      ref,
      stripUndefined({
        ...product,
        updatedAt: new Date().toISOString(),
      }),
      { merge: true }
    );
  }

  static async deleteProduct(productId: string): Promise<void> {
    if (!firestoreDb || !isFirebaseConfigured) return;
    await deleteDoc(doc(firestoreDb, PRODUCTS_COLLECTION, productId));
  }

  static async seedProductsIfEmpty(initialProducts: Product[]): Promise<void> {
    if (!firestoreDb || !isFirebaseConfigured || initialProducts.length === 0) return;
    try {
      const snap = await getDocs(collection(firestoreDb, PRODUCTS_COLLECTION));
      if (!snap.empty) return;
      await Promise.all(initialProducts.map((p) => this.upsertProduct(p)));
    } catch (err: any) {
      console.warn('No se pudo inicializar catálogo en nube:', err?.message);
    }
  }

  // ==================== CLIENTES ====================

  static subscribeCustomers(
    onData: (customers: Customer[]) => void,
    onEmpty?: () => void
  ): () => void {
    if (!firestoreDb || !isFirebaseConfigured) return () => {};
    const colRef = collection(firestoreDb, CUSTOMERS_COLLECTION);
    return onSnapshot(
      colRef,
      (snapshot) => {
        if (snapshot.empty) {
          onEmpty?.();
          return;
        }
        const items: Customer[] = [];
        snapshot.forEach((docSnap) => items.push(mapDocToCustomer(docSnap)));
        items.sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        onData(items);
      },
      (err) => {
        console.warn('Suscripción de clientes pausada:', err?.message);
      }
    );
  }

  static subscribeCustomerByUserId(
    userId: string,
    onData: (customers: Customer[]) => void
  ): () => void {
    if (!firestoreDb || !isFirebaseConfigured || !userId) return () => {};
    const q = query(
      collection(firestoreDb, CUSTOMERS_COLLECTION),
      where('userId', '==', userId)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const items: Customer[] = [];
        snapshot.forEach((docSnap) => items.push(mapDocToCustomer(docSnap)));
        onData(items);
      },
      (err) => {
        console.warn('Suscripción de perfil cliente pausada:', err?.message);
      }
    );
  }

  static async upsertCustomer(customer: Customer, ownerUserId?: string): Promise<void> {
    if (!firestoreDb || !isFirebaseConfigured) return;
    const ref = doc(firestoreDb, CUSTOMERS_COLLECTION, customer.id);
    await setDoc(
      ref,
      stripUndefined({
        ...customer,
        userId: ownerUserId,
        updatedAt: new Date().toISOString(),
      }),
      { merge: true }
    );
  }

  static async deleteCustomer(customerId: string): Promise<void> {
    if (!firestoreDb || !isFirebaseConfigured) return;
    await deleteDoc(doc(firestoreDb, CUSTOMERS_COLLECTION, customerId));
  }

  static async seedCustomersIfEmpty(initialCustomers: Customer[]): Promise<void> {
    if (!firestoreDb || !isFirebaseConfigured || initialCustomers.length === 0) return;
    try {
      const snap = await getDocs(collection(firestoreDb, CUSTOMERS_COLLECTION));
      if (!snap.empty) return;
      await Promise.all(initialCustomers.map((c) => this.upsertCustomer(c)));
    } catch (err: any) {
      console.warn('No se pudo inicializar clientes en nube:', err?.message);
    }
  }

  // ==================== DISTRITOS ====================

  static async fetchDistricts(): Promise<string[] | null> {
    if (!firestoreDb || !isFirebaseConfigured) return null;
    try {
      const snap = await getDoc(
        doc(firestoreDb, SETTINGS_COLLECTION, DISTRICTS_DOC_ID)
      );
      if (snap.exists()) {
        const data = snap.data();
        if (Array.isArray(data.items) && data.items.length > 0) {
          return data.items as string[];
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  static subscribeDistricts(
    onData: (districts: string[]) => void
  ): () => void {
    if (!firestoreDb || !isFirebaseConfigured) return () => {};
    const ref = doc(firestoreDb, SETTINGS_COLLECTION, DISTRICTS_DOC_ID);
    return onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (Array.isArray(data.items) && data.items.length > 0) {
            onData(data.items as string[]);
          }
        }
      },
      (err) => {
        console.warn('Suscripción de distritos pausada:', err?.message);
      }
    );
  }

  static async saveDistricts(districts: string[]): Promise<void> {
    if (!firestoreDb || !isFirebaseConfigured) return;
    await setDoc(
      doc(firestoreDb, SETTINGS_COLLECTION, DISTRICTS_DOC_ID),
      {
        items: districts,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  }

  // ==================== FLOTA / CONDUCTORES ====================

  static subscribeDrivers(
    onData: (drivers: UserAccount[]) => void,
    onEmpty?: () => void
  ): () => void {
    if (!firestoreDb || !isFirebaseConfigured) return () => {};
    const colRef = collection(firestoreDb, DRIVERS_COLLECTION);
    return onSnapshot(
      colRef,
      (snapshot) => {
        if (snapshot.empty) {
          onEmpty?.();
          return;
        }
        const items: UserAccount[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          items.push({
            id: docSnap.id,
            username: d.username || docSnap.id,
            name: d.name || 'Conductor',
            phone: d.phone || '',
            email: d.email || undefined,
            role: 'DISTRIBUTOR',
            vehicleInfo: d.vehicleInfo || undefined,
            driverCode: d.driverCode || undefined,
            specialtyCategory: d.specialtyCategory || 'WATER',
            specialtyLabel: d.specialtyLabel || undefined,
            allowedCategories: Array.isArray(d.allowedCategories) ? d.allowedCategories : undefined,
            maxWeightKg: typeof d.maxWeightKg === 'number' ? d.maxWeightKg : undefined,
            maxStops: typeof d.maxStops === 'number' ? d.maxStops : undefined,
            availabilityStatus: d.availabilityStatus || 'AVAILABLE',
            hasSealedCompartment: Boolean(d.hasSealedCompartment),
          });
        });
        onData(items);
      },
      (err) => {
        console.warn('Suscripción de flota pausada:', err?.message);
      }
    );
  }

  static async upsertDriver(driver: UserAccount): Promise<void> {
    if (!firestoreDb || !isFirebaseConfigured) return;
    const { password: _removed, ...safeDriver } = driver;
    await setDoc(
      doc(firestoreDb, DRIVERS_COLLECTION, safeDriver.id),
      stripUndefined({
        ...safeDriver,
        role: 'DISTRIBUTOR',
        updatedAt: new Date().toISOString(),
      }),
      { merge: true }
    );
  }

  static async deleteDriver(driverId: string): Promise<void> {
    if (!firestoreDb || !isFirebaseConfigured) return;
    await deleteDoc(doc(firestoreDb, DRIVERS_COLLECTION, driverId));
  }

  static async seedDriversIfEmpty(initialDrivers: UserAccount[]): Promise<void> {
    if (!firestoreDb || !isFirebaseConfigured || initialDrivers.length === 0) return;
    try {
      const snap = await getDocs(collection(firestoreDb, DRIVERS_COLLECTION));
      if (!snap.empty) return;
      await Promise.all(initialDrivers.map((d) => this.upsertDriver(d)));
    } catch (err: any) {
      console.warn('No se pudo inicializar flota en nube:', err?.message);
    }
  }
}
