import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { Customer, INITIAL_CUSTOMERS } from '../../domain/models/Customer';
import { useAuth } from './AuthContext';
import { FirestoreCatalogService } from '../../infrastructure/services/firestoreCatalogService';

const CUSTOMERS_STORAGE_KEY = '@gestor_rutas_customers_v3_tacna';
const CUSTOMERS_PENDING_KEY = '@gestor_rutas_customers_pending_v1';

interface PendingCustomerUpsert {
  customer: Customer;
  ownerUserId?: string;
}

interface CustomerPendingQueue {
  upserts: Record<string, PendingCustomerUpsert>;
  deletes: string[];
}

const emptyQueue = (): CustomerPendingQueue => ({ upserts: {}, deletes: [] });

export interface CustomerContextType {
  customers: Customer[];
  isLoading: boolean;
  addCustomer: (data: Omit<Customer, 'id' | 'createdAt'> & { id?: string }) => Customer;
  updateCustomer: (customer: Customer) => void;
  deleteCustomer: (id: string) => void;
  getCustomerById: (id: string) => Customer | undefined;
  resetToInitialCustomers: () => void;
}

const CustomerContext = createContext<CustomerContextType | undefined>(undefined);

export const CustomerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const isLoadedRef = useRef(false);
  const pendingQueueRef = useRef<CustomerPendingQueue>(emptyQueue());
  const isFlushingRef = useRef(false);

  const persistQueue = useCallback(async (queue: CustomerPendingQueue) => {
    pendingQueueRef.current = queue;
    try {
      await AsyncStorage.setItem(CUSTOMERS_PENDING_KEY, JSON.stringify(queue));
    } catch {
      // Ignorar fallo secundario
    }
  }, []);

  const mergeWithPendingQueue = useCallback((cloudItems: Customer[]): Customer[] => {
    const queue = pendingQueueRef.current;
    const deletedSet = new Set(queue.deletes);
    const mergedMap = new Map<string, Customer>();

    cloudItems.forEach((item) => {
      if (!deletedSet.has(item.id)) {
        mergedMap.set(item.id, item);
      }
    });

    Object.values(queue.upserts).forEach(({ customer }) => {
      mergedMap.set(customer.id, customer);
    });

    return Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, []);

  const flushPendingQueue = useCallback(async () => {
    if (
      isFlushingRef.current ||
      !isAuthenticated ||
      !FirestoreCatalogService.isEnabled()
    ) {
      return;
    }

    const queue = pendingQueueRef.current;
    const upsertEntries = Object.values(queue.upserts);
    const deleteList = user?.role === 'ADMIN' ? [...queue.deletes] : [];
    if (upsertEntries.length === 0 && deleteList.length === 0) return;

    isFlushingRef.current = true;
    const remainingUpserts: Record<string, PendingCustomerUpsert> = { ...queue.upserts };
    const remainingDeletes: string[] = [...queue.deletes];

    try {
      for (const entry of upsertEntries) {
        // Un cliente solo puede sincronizar su propio registro
        if (
          user?.role === 'CLIENT' &&
          entry.ownerUserId &&
          entry.ownerUserId !== user.id
        ) {
          continue;
        }
        try {
          await FirestoreCatalogService.upsertCustomer(
            entry.customer,
            entry.ownerUserId || (user?.role === 'CLIENT' ? user.id : undefined)
          );
          delete remainingUpserts[entry.customer.id];
        } catch {
          // Mantener en cola para reintentar al volver la red
        }
      }

      for (const id of deleteList) {
        try {
          await FirestoreCatalogService.deleteCustomer(id);
          const idx = remainingDeletes.indexOf(id);
          if (idx !== -1) remainingDeletes.splice(idx, 1);
        } catch {
          // Mantener en cola
        }
      }

      await persistQueue({
        upserts: remainingUpserts,
        deletes: remainingDeletes,
      });
    } finally {
      isFlushingRef.current = false;
    }
  }, [isAuthenticated, user?.id, user?.role, persistQueue]);

  // 1. Carga offline-first desde AsyncStorage
  useEffect(() => {
    const loadCustomers = async () => {
      try {
        const [stored, pendingRaw] = await Promise.all([
          AsyncStorage.getItem(CUSTOMERS_STORAGE_KEY),
          AsyncStorage.getItem(CUSTOMERS_PENDING_KEY),
        ]);

        if (pendingRaw) {
          try {
            const parsedQueue = JSON.parse(pendingRaw) as CustomerPendingQueue;
            pendingQueueRef.current = {
              upserts: parsedQueue?.upserts || {},
              deletes: Array.isArray(parsedQueue?.deletes) ? parsedQueue.deletes : [],
            };
          } catch {
            pendingQueueRef.current = emptyQueue();
          }
        }

        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setCustomers(parsed);
          } else {
            setCustomers(FirestoreCatalogService.isEnabled() ? [] : INITIAL_CUSTOMERS);
          }
        } else {
          setCustomers(FirestoreCatalogService.isEnabled() ? [] : INITIAL_CUSTOMERS);
        }
      } catch (err) {
        console.warn('Error loading customers from AsyncStorage', err);
        setCustomers(FirestoreCatalogService.isEnabled() ? [] : INITIAL_CUSTOMERS);
      } finally {
        setIsLoading(false);
        isLoadedRef.current = true;
      }
    };

    loadCustomers();
  }, []);

  // 2. Respaldo automático en caché local
  useEffect(() => {
    if (!isLoadedRef.current) return;
    AsyncStorage.setItem(CUSTOMERS_STORAGE_KEY, JSON.stringify(customers)).catch(() => {});
  }, [customers]);

  // 3. Reintento automático al recuperar conectividad
  useEffect(() => {
    if (!isAuthenticated) {
      if (FirestoreCatalogService.isEnabled()) {
        setCustomers([]);
      }
      return;
    }
    flushPendingQueue();
    const unsubscribeNet = NetInfo.addEventListener((netState) => {
      if (netState.isConnected && netState.isInternetReachable !== false) {
        flushPendingQueue();
      }
    });
    return () => unsubscribeNet();
  }, [isAuthenticated, flushPendingQueue]);

  // 4. Suscripción en tiempo real a Firestore según rol (RBAC)
  useEffect(() => {
    if (!isAuthenticated || !user?.id || !FirestoreCatalogService.isEnabled()) {
      return;
    }

    if (user.role === 'ADMIN' || user.role === 'DISTRIBUTOR') {
      return FirestoreCatalogService.subscribeCustomers(
        (cloudCustomers) => {
          setCustomers(mergeWithPendingQueue(cloudCustomers));
        },
        () => {
          if (user.role === 'ADMIN') {
            FirestoreCatalogService.seedCustomersIfEmpty(INITIAL_CUSTOMERS).catch(() => {});
          }
        }
      );
    }

    // Cliente: únicamente escucha su propia ficha para mantener dirección y GPS en cualquier dispositivo
    return FirestoreCatalogService.subscribeCustomerByUserId(user.id, (ownRecords) => {
      setCustomers(mergeWithPendingQueue(ownRecords));
    });
  }, [isAuthenticated, user?.id, user?.role, mergeWithPendingQueue]);

  const queueUpsertAndSync = useCallback(
    (customer: Customer, ownerUserId?: string) => {
      const nextQueue: CustomerPendingQueue = {
        upserts: {
          ...pendingQueueRef.current.upserts,
          [customer.id]: { customer, ownerUserId },
        },
        deletes: pendingQueueRef.current.deletes.filter((d) => d !== customer.id),
      };
      persistQueue(nextQueue).then(() => flushPendingQueue());
    },
    [persistQueue, flushPendingQueue]
  );

  const addCustomer = useCallback(
    (data: Omit<Customer, 'id' | 'createdAt'> & { id?: string }): Customer => {
      const newCustomer: Customer = {
        ...data,
        id: data.id || `cust-${Date.now()}`,
        createdAt: new Date().toISOString(),
      };
      setCustomers((prev) => [newCustomer, ...prev]);
      if (isAuthenticated) {
        queueUpsertAndSync(
          newCustomer,
          user?.role === 'CLIENT' ? user.id : undefined
        );
      }
      return newCustomer;
    },
    [isAuthenticated, user?.id, user?.role, queueUpsertAndSync]
  );

  const updateCustomer = useCallback(
    (customer: Customer) => {
      setCustomers((prev) =>
        prev.map((item) => (item.id === customer.id ? customer : item))
      );
      if (isAuthenticated) {
        queueUpsertAndSync(
          customer,
          user?.role === 'CLIENT' ? user.id : undefined
        );
      }
    },
    [isAuthenticated, user?.id, user?.role, queueUpsertAndSync]
  );

  const deleteCustomer = useCallback(
    (id: string) => {
      if (user?.role !== 'ADMIN') return;
      setCustomers((prev) => prev.filter((item) => item.id !== id));
      const nextUpserts = { ...pendingQueueRef.current.upserts };
      delete nextUpserts[id];
      const nextDeletes = pendingQueueRef.current.deletes.includes(id)
        ? pendingQueueRef.current.deletes
        : [...pendingQueueRef.current.deletes, id];
      persistQueue({ upserts: nextUpserts, deletes: nextDeletes }).then(() =>
        flushPendingQueue()
      );
    },
    [user?.role, persistQueue, flushPendingQueue]
  );

  const getCustomerById = useCallback(
    (id: string) => {
      return customers.find((item) => item.id === id);
    },
    [customers]
  );

  const resetToInitialCustomers = useCallback(() => {
    if (user?.role !== 'ADMIN') return;
    setCustomers(INITIAL_CUSTOMERS);
    const upserts: Record<string, PendingCustomerUpsert> = {};
    INITIAL_CUSTOMERS.forEach((c) => {
      upserts[c.id] = { customer: c };
    });
    persistQueue({ upserts, deletes: [] }).then(() => flushPendingQueue());
  }, [user?.role, persistQueue, flushPendingQueue]);

  const value = useMemo(
    () => ({
      customers,
      isLoading,
      addCustomer,
      updateCustomer,
      deleteCustomer,
      getCustomerById,
      resetToInitialCustomers,
    }),
    [
      customers,
      isLoading,
      addCustomer,
      updateCustomer,
      deleteCustomer,
      getCustomerById,
      resetToInitialCustomers,
    ]
  );

  return <CustomerContext.Provider value={value}>{children}</CustomerContext.Provider>;
};

export const useCustomers = (): CustomerContextType => {
  const context = useContext(CustomerContext);
  if (!context) {
    throw new Error('useCustomers debe utilizarse dentro de un CustomerProvider');
  }
  return context;
};
