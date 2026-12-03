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
import { Product, INITIAL_PRODUCTS } from '../../domain/models/Product';
import { useAuth } from './AuthContext';
import { FirestoreCatalogService } from '../../infrastructure/services/firestoreCatalogService';

const PRODUCTS_STORAGE_KEY = '@gestor_rutas_products_v1';
const PRODUCTS_PENDING_KEY = '@gestor_rutas_products_pending_v1';

interface ProductPendingQueue {
  upserts: Record<string, Product>;
  deletes: string[];
}

const emptyQueue = (): ProductPendingQueue => ({ upserts: {}, deletes: [] });

export interface ProductContextType {
  products: Product[];
  isLoading: boolean;
  addProduct: (data: Omit<Product, 'id' | 'createdAt'> & { id?: string }) => Product;
  updateProduct: (product: Product) => void;
  deleteProduct: (id: string) => void;
  getProductById: (id: string) => Product | undefined;
  resetToInitialProducts: () => void;
}

const ProductContext = createContext<ProductContextType | undefined>(undefined);

export const ProductProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const isLoadedRef = useRef(false);
  const pendingQueueRef = useRef<ProductPendingQueue>(emptyQueue());
  const isFlushingRef = useRef(false);

  const persistQueue = useCallback(async (queue: ProductPendingQueue) => {
    pendingQueueRef.current = queue;
    try {
      await AsyncStorage.setItem(PRODUCTS_PENDING_KEY, JSON.stringify(queue));
    } catch {
      // Ignorar fallo de caché secundaria
    }
  }, []);

  const mergeWithPendingQueue = useCallback((cloudItems: Product[]): Product[] => {
    const queue = pendingQueueRef.current;
    const deletedSet = new Set(queue.deletes);
    const mergedMap = new Map<string, Product>();

    cloudItems.forEach((item) => {
      if (!deletedSet.has(item.id)) {
        mergedMap.set(item.id, item);
      }
    });

    Object.values(queue.upserts).forEach((localPending) => {
      mergedMap.set(localPending.id, localPending);
    });

    return Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, []);

  const flushPendingQueue = useCallback(async () => {
    if (
      isFlushingRef.current ||
      !isAuthenticated ||
      user?.role !== 'ADMIN' ||
      !FirestoreCatalogService.isEnabled()
    ) {
      return;
    }

    const queue = pendingQueueRef.current;
    const upsertList = Object.values(queue.upserts);
    const deleteList = [...queue.deletes];
    if (upsertList.length === 0 && deleteList.length === 0) return;

    isFlushingRef.current = true;
    const remainingUpserts: Record<string, Product> = { ...queue.upserts };
    const remainingDeletes: string[] = [...queue.deletes];

    try {
      for (const item of upsertList) {
        try {
          await FirestoreCatalogService.upsertProduct(item);
          delete remainingUpserts[item.id];
        } catch {
          // Mantener en cola para el próximo reintento con red
        }
      }

      for (const id of deleteList) {
        try {
          await FirestoreCatalogService.deleteProduct(id);
          const idx = remainingDeletes.indexOf(id);
          if (idx !== -1) remainingDeletes.splice(idx, 1);
        } catch {
          // Mantener en cola para el próximo reintento con red
        }
      }

      await persistQueue({
        upserts: remainingUpserts,
        deletes: remainingDeletes,
      });
    } finally {
      isFlushingRef.current = false;
    }
  }, [isAuthenticated, user?.role, persistQueue]);

  // 1. Carga offline-first desde AsyncStorage (productos + cola pendiente)
  useEffect(() => {
    const loadProducts = async () => {
      try {
        const [stored, pendingRaw] = await Promise.all([
          AsyncStorage.getItem(PRODUCTS_STORAGE_KEY),
          AsyncStorage.getItem(PRODUCTS_PENDING_KEY),
        ]);

        if (pendingRaw) {
          try {
            const parsedQueue = JSON.parse(pendingRaw) as ProductPendingQueue;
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
            setProducts(parsed);
          } else {
            setProducts(INITIAL_PRODUCTS);
          }
        } else {
          setProducts(INITIAL_PRODUCTS);
        }
      } catch (err) {
        console.warn('Error loading products from AsyncStorage', err);
        setProducts(INITIAL_PRODUCTS);
      } finally {
        setIsLoading(false);
        isLoadedRef.current = true;
      }
    };

    loadProducts();
  }, []);

  // 2. Respaldo automático en caché local
  useEffect(() => {
    if (!isLoadedRef.current) return;
    AsyncStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(products)).catch(() => {});
  }, [products]);

  // 3. Reintento automático al recuperar conectividad
  useEffect(() => {
    if (!isAuthenticated || user?.role !== 'ADMIN') return;
    flushPendingQueue();
    const unsubscribeNet = NetInfo.addEventListener((netState) => {
      if (netState.isConnected && netState.isInternetReachable !== false) {
        flushPendingQueue();
      }
    });
    return () => unsubscribeNet();
  }, [isAuthenticated, user?.role, flushPendingQueue]);

  // 4. Suscripción en tiempo real a Firestore respetando cambios locales pendientes
  useEffect(() => {
    if (!isAuthenticated || !FirestoreCatalogService.isEnabled()) return;

    const unsubscribe = FirestoreCatalogService.subscribeProducts(
      (cloudProducts) => {
        setProducts(mergeWithPendingQueue(cloudProducts));
      },
      () => {
        if (user?.role === 'ADMIN') {
          FirestoreCatalogService.seedProductsIfEmpty(INITIAL_PRODUCTS).catch(() => {});
        }
      }
    );

    return () => {
      unsubscribe();
    };
  }, [isAuthenticated, user?.role, mergeWithPendingQueue]);

  const queueUpsertAndSync = useCallback(
    (item: Product) => {
      const nextQueue: ProductPendingQueue = {
        upserts: { ...pendingQueueRef.current.upserts, [item.id]: item },
        deletes: pendingQueueRef.current.deletes.filter((d) => d !== item.id),
      };
      persistQueue(nextQueue).then(() => flushPendingQueue());
    },
    [persistQueue, flushPendingQueue]
  );

  const addProduct = useCallback(
    (data: Omit<Product, 'id' | 'createdAt'> & { id?: string }): Product => {
      const newProduct: Product = {
        ...data,
        id: data.id || `prod-${Date.now()}`,
        createdAt: new Date().toISOString(),
      };
      if (user?.role !== 'ADMIN') return newProduct;

      setProducts((prev) => [newProduct, ...prev]);
      queueUpsertAndSync(newProduct);
      return newProduct;
    },
    [user?.role, queueUpsertAndSync]
  );

  const updateProduct = useCallback(
    (product: Product) => {
      if (user?.role !== 'ADMIN') return;
      setProducts((prev) =>
        prev.map((item) => (item.id === product.id ? product : item))
      );
      queueUpsertAndSync(product);
    },
    [user?.role, queueUpsertAndSync]
  );

  const deleteProduct = useCallback(
    (id: string) => {
      if (user?.role !== 'ADMIN') return;
      setProducts((prev) => prev.filter((item) => item.id !== id));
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

  const getProductById = useCallback(
    (id: string) => {
      return products.find((item) => item.id === id);
    },
    [products]
  );

  const resetToInitialProducts = useCallback(() => {
    if (user?.role !== 'ADMIN') return;
    setProducts(INITIAL_PRODUCTS);
    const upserts: Record<string, Product> = {};
    INITIAL_PRODUCTS.forEach((p) => {
      upserts[p.id] = p;
    });
    persistQueue({ upserts, deletes: [] }).then(() => flushPendingQueue());
  }, [user?.role, persistQueue, flushPendingQueue]);

  const value = useMemo(
    () => ({
      products,
      isLoading,
      addProduct,
      updateProduct,
      deleteProduct,
      getProductById,
      resetToInitialProducts,
    }),
    [
      products,
      isLoading,
      addProduct,
      updateProduct,
      deleteProduct,
      getProductById,
      resetToInitialProducts,
    ]
  );

  return <ProductContext.Provider value={value}>{children}</ProductContext.Provider>;
};

export const useProducts = (): ProductContextType => {
  const context = useContext(ProductContext);
  if (!context) {
    throw new Error('useProducts debe utilizarse dentro de un ProductProvider');
  }
  return context;
};
