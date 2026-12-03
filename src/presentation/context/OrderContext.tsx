import React, {
  createContext,
  useContext,
  useReducer,
  useMemo,
  useCallback,
  useEffect,
  useState,
  useRef,
} from 'react';
import NetInfo from '@react-native-community/netinfo';
import {
  Order,
  OrderFilter,
  OrderStatus,
  OrderStatistics,
  RouteLoadItem,
} from '../../domain/models/Order';
import { User } from '../../domain/models/User';
import {
  orderReducer,
  initialOrderState,
  OrderState,
} from '../../context/orderReducer';
import { sqliteOrderRepository } from '../../infrastructure/repositories/SQLiteOrderRepository';
import {
  orderSyncService,
  SyncExecutionResult,
} from '../../infrastructure/services/orderSyncService';
import { FirestoreOrderService } from '../../infrastructure/services/firestoreOrderService';
import { isFirebaseConfigured } from '../../infrastructure/firebase/firebaseConfig';
import { useAuth } from './AuthContext';
import { calculateOrderStatistics, calculateRouteLoad } from '../../utils/formatters';
import { getDynamicPriority } from '../../utils/priorityHelper';
import { hapticImpact, hapticNotification } from '../../utils/haptics';

export interface OrderContextType {
  state: OrderState;
  orders: Order[];
  filteredOrders: Order[];
  statistics: OrderStatistics;
  routeLoad: RouteLoadItem[];
  filter: OrderFilter;
  isLoading: boolean;
  // Estado de red y cola de sincronización
  isOnline: boolean;
  isSyncing: boolean;
  pendingSyncCount: number;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  isCloudConfigured: boolean;
  // Selectores por usuario / rol
  getOrdersForUser: (user: User | null) => Order[];
  getOrdersByAuthenticatedUser: () => Order[];
  getStatisticsForUser: (user: User | null) => OrderStatistics;
  getRouteLoadForUser: (user: User | null) => RouteLoadItem[];
  // Acciones CRUD locales (SQLite) + sincronización nube
  addOrder: (order: Order) => Promise<void>;
  updateOrder: (order: Order) => Promise<void>;
  changeStatus: (id: string, status: OrderStatus, deliveredAt?: string) => Promise<void>;
  updateOrderStatus: (id: string, status: OrderStatus, deliveredAt?: string) => Promise<void>;
  updateOrderLocation: (id: string, latitude: number, longitude: number) => Promise<void>;
  attachOrderEvidence: (orderId: string, localUri: string) => Promise<void>;
  removeOrderEvidence: (orderId: string) => Promise<void>;
  loadDemoOrders: (demoOrders: Order[]) => Promise<void>;
  deleteOrder: (id: string) => Promise<void>;
  clearAllOrders: () => Promise<void>;
  syncNow: (pullFromCloud?: boolean) => Promise<SyncExecutionResult>;
  setFilter: (filter: Partial<OrderFilter>) => void;
  resetFilters: () => void;
  getOrderById: (id: string) => Order | undefined;
}

const OrderContext = createContext<OrderContextType | undefined>(undefined);

export const OrderProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user, isAuthenticated } = useAuth();
  const [state, dispatch] = useReducer(orderReducer, initialOrderState);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const isSyncingRef = useRef<boolean>(false);
  const wasOnlineRef = useRef<boolean | null>(null);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const refreshOrdersFromSQLite = useCallback(async () => {
    const storedOrders = await sqliteOrderRepository.getAllOrders();
    if (isMountedRef.current) {
      dispatch({ type: 'SET_ORDERS', payload: storedOrders });
    }
  }, []);

  // 1. Carga inicial desde SQLite local (offline-first)
  useEffect(() => {
    const loadInitial = async () => {
      try {
        setIsLoading(true);
        await sqliteOrderRepository.init();
        await refreshOrdersFromSQLite();
      } catch (err) {
        console.warn('Error al recuperar pedidos desde SQLite:', err);
      } finally {
        if (isMountedRef.current) {
          setIsLoading(false);
        }
      }
    };

    loadInitial();
  }, [refreshOrdersFromSQLite]);

  // 2. Ejecución de sincronización protegida contra ejecuciones concurrentes
  const syncNow = useCallback(
    async (pullFromCloud = true): Promise<SyncExecutionResult> => {
      if (isSyncingRef.current || orderSyncService.getIsRunning()) {
        return {
          skipped: true,
          reason: 'Sincronización ya en curso.',
          syncedCount: 0,
          deletedCount: 0,
          pulledCount: 0,
          failedCount: 0,
          errors: [],
          timestamp: new Date().toISOString(),
        };
      }

      isSyncingRef.current = true;
      if (isMountedRef.current) {
        setIsSyncing(true);
        setLastSyncError(null);
      }

      try {
        const result = await orderSyncService.syncPendingOrders({
          userId: user?.id,
          role: user?.role,
          pullFromCloud: Boolean(pullFromCloud && isAuthenticated),
        });

        await refreshOrdersFromSQLite();

        if (isMountedRef.current) {
          if (!result.skipped) {
            setLastSyncAt(result.timestamp);
          }
          if (result.failedCount > 0 && result.errors.length > 0) {
            setLastSyncError(result.errors[0]);
          } else if (result.skipped && result.reason && !isOnline) {
            setLastSyncError(null);
          } else {
            setLastSyncError(null);
          }
        }

        return result;
      } catch (err: any) {
        const msg = err?.message || 'Error inesperado durante la sincronización.';
        if (isMountedRef.current) {
          setLastSyncError(msg);
        }
        return {
          skipped: false,
          syncedCount: 0,
          deletedCount: 0,
          pulledCount: 0,
          failedCount: 1,
          errors: [msg],
          timestamp: new Date().toISOString(),
        };
      } finally {
        isSyncingRef.current = false;
        if (isMountedRef.current) {
          setIsSyncing(false);
        }
      }
    },
    [user?.id, user?.role, isAuthenticated, isOnline, refreshOrdersFromSQLite]
  );

  // 3. Monitoreo de red con NetInfo y disparo automático al recuperar conectividad
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((netState) => {
      const online = Boolean(
        netState.isConnected && netState.isInternetReachable !== false
      );
      if (isMountedRef.current) {
        setIsOnline(online);
      }

      const previouslyOnline = wasOnlineRef.current;
      wasOnlineRef.current = online;

      // Disparar sincronización automática al recuperar red o al detectar red inicial estando autenticado
      if (online && isAuthenticated && isFirebaseConfigured && previouslyOnline === false) {
        syncNow(true);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [isAuthenticated, syncNow]);

  // 4. Sincronización inicial al iniciar sesión y limpieza en memoria al salir
  useEffect(() => {
    if (!isAuthenticated) {
      dispatch({ type: 'SET_ORDERS', payload: [] });
      setLastSyncError(null);
      return;
    }
    if (isOnline && isFirebaseConfigured && !isLoading) {
      refreshOrdersFromSQLite().then(() => syncNow(true));
    } else if (!isLoading) {
      refreshOrdersFromSQLite();
    }
  }, [isAuthenticated, user?.id, isLoading]);

  // 5. Suscripción en tiempo real a Firestore (onSnapshot) con reconciliación de borrados
  useEffect(() => {
    if (!isAuthenticated || !user?.id || !isOnline || !FirestoreOrderService.isEnabled()) {
      return;
    }

    const unsubscribe = FirestoreOrderService.subscribeOrdersForUser(
      user.id,
      user.role,
      async (cloudOrders) => {
        try {
          await sqliteOrderRepository.reconcileCloudOrders(cloudOrders, {
            userId: user.id,
            role: user.role,
          });
          await refreshOrdersFromSQLite();
          if (isMountedRef.current) {
            setLastSyncAt(new Date().toISOString());
          }
        } catch (err) {
          console.warn('Error aplicando actualización en tiempo real:', err);
        }
      },
      (err) => {
        console.warn('Escucha en tiempo real pausada:', err?.message);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [isAuthenticated, user?.id, user?.role, isOnline, refreshOrdersFromSQLite]);

  const enrichedOrders = useMemo(() => {
    return state.orders.map((order) => ({
      ...order,
      dynamicPriority: getDynamicPriority(order),
    }));
  }, [state.orders]);

  const pendingSyncCount = useMemo(() => {
    if (!user) return 0;
    const scopedOrders =
      user.role === 'CLIENT'
        ? state.orders.filter(
            (o) =>
              o.userId === user.id ||
              (user.customerId && o.customerId === user.customerId)
          )
        : state.orders;
    return scopedOrders.filter((o) => !o.synced || o.syncStatus !== 'SYNCED').length;
  }, [state.orders, user]);

  const filteredOrders = useMemo(() => {
    const { status, category, priority, district, searchQuery } = state.filter;
    const query = searchQuery.trim().toLowerCase();

    return enrichedOrders.filter((order) => {
      if (status !== 'ALL' && order.status !== status) return false;
      if (category !== 'ALL' && order.category !== category) return false;
      if (priority !== 'ALL' && order.priority !== priority) return false;
      if (district !== 'ALL' && order.district !== district) return false;

      if (query.length > 0) {
        const matchName = order.customerName.toLowerCase().includes(query);
        const matchAddress = order.deliveryAddress.toLowerCase().includes(query);
        const matchDistrict = order.district.toLowerCase().includes(query);
        const matchCode = order.orderCode.toLowerCase().includes(query);
        const matchPhone = order.customerPhone.includes(query);
        return matchName || matchAddress || matchDistrict || matchCode || matchPhone;
      }

      return true;
    });
  }, [enrichedOrders, state.filter]);

  const statistics: OrderStatistics = useMemo(() => {
    return calculateOrderStatistics(state.orders);
  }, [state.orders]);

  const routeLoad: RouteLoadItem[] = useMemo(() => {
    return calculateRouteLoad(state.orders);
  }, [state.orders]);

  const getOrdersForUser = useCallback(
    (targetUser: User | null): Order[] => {
      if (!targetUser) return state.orders;

      if (targetUser.role === 'CLIENT') {
        return state.orders.filter(
          (o) =>
            (o.userId && o.userId === targetUser.id) ||
            (targetUser.customerId && o.customerId === targetUser.customerId)
        );
      }

      if (targetUser.role === 'DISTRIBUTOR') {
        const specialty = targetUser.specialtyCategory || 'WATER';
        return state.orders.filter(
          (o) => o.category === specialty || (o.userId && o.userId === targetUser.id)
        );
      }

      return state.orders;
    },
    [state.orders]
  );

  const getOrdersByAuthenticatedUser = useCallback((): Order[] => {
    if (!user) return [];
    return state.orders.filter(
      (o) =>
        o.userId === user.id ||
        (user.customerId && o.customerId === user.customerId)
    );
  }, [state.orders, user]);

  const getStatisticsForUser = useCallback(
    (targetUser: User | null): OrderStatistics => {
      const userOrders = getOrdersForUser(targetUser);
      return calculateOrderStatistics(userOrders);
    },
    [getOrdersForUser]
  );

  const getRouteLoadForUser = useCallback(
    (targetUser: User | null): RouteLoadItem[] => {
      const userOrders = getOrdersForUser(targetUser);
      return calculateRouteLoad(userOrders);
    },
    [getOrdersForUser]
  );

  const addOrder = useCallback(
    async (order: Order) => {
      const now = new Date().toISOString();
      const orderWithMeta: Order = {
        ...order,
        userId: order.userId || user?.id,
        synced: false,
        syncStatus: 'PENDING',
        updatedAt: now,
      };

      dispatch({ type: 'ADD_ORDER', payload: orderWithMeta });
      await sqliteOrderRepository.createOrder(orderWithMeta);
      hapticNotification('success');

      if (isOnline && isFirebaseConfigured) {
        syncNow(false);
      }
    },
    [user?.id, isOnline, syncNow]
  );

  const updateOrder = useCallback(
    async (order: Order) => {
      const now = new Date().toISOString();
      const updatedOrder: Order = {
        ...order,
        userId: order.userId || user?.id,
        synced: false,
        syncStatus: 'PENDING',
        lastSyncError: undefined,
        updatedAt: now,
      };

      dispatch({ type: 'UPDATE_ORDER', payload: updatedOrder });
      await sqliteOrderRepository.updateOrder(updatedOrder);
      hapticNotification('success');

      if (isOnline && isFirebaseConfigured) {
        syncNow(false);
      }
    },
    [user?.id, isOnline, syncNow]
  );

  const changeStatus = useCallback(
    async (id: string, status: OrderStatus, deliveredAt?: string) => {
      dispatch({
        type: 'CHANGE_STATUS',
        payload: { id, status, deliveredAt },
      });
      await sqliteOrderRepository.updateStatus(id, status);

      if (status === 'DELIVERED') {
        hapticNotification('success');
      } else {
        hapticImpact('medium');
      }

      if (isOnline && isFirebaseConfigured) {
        syncNow(false);
      }
    },
    [isOnline, syncNow]
  );

  const updateOrderStatus = useCallback(
    async (id: string, status: OrderStatus, deliveredAt?: string) => {
      await changeStatus(id, status, deliveredAt);
    },
    [changeStatus]
  );

  const updateOrderLocation = useCallback(
    async (id: string, latitude: number, longitude: number) => {
      const existing = state.orders.find((o) => o.id === id);
      if (existing) {
        const updated: Order = {
          ...existing,
          latitude,
          longitude,
          synced: false,
          syncStatus: 'PENDING',
          updatedAt: new Date().toISOString(),
        };
        dispatch({ type: 'UPDATE_ORDER', payload: updated });
        await sqliteOrderRepository.updateOrder(updated);
        hapticImpact('light');

        if (isOnline && isFirebaseConfigured) {
          syncNow(false);
        }
      }
    },
    [state.orders, isOnline, syncNow]
  );

  const attachOrderEvidence = useCallback(
    async (orderId: string, localUri: string) => {
      const existing = state.orders.find((o) => o.id === orderId);
      if (!existing) return;

      const updated: Order = {
        ...existing,
        evidenceUri: localUri,
        evidenceUrl: undefined,
        synced: false,
        syncStatus: 'PENDING',
        lastSyncError: undefined,
        updatedAt: new Date().toISOString(),
      };

      dispatch({ type: 'UPDATE_ORDER', payload: updated });
      await sqliteOrderRepository.updateOrder(updated);
      hapticNotification('success');

      if (isOnline && isFirebaseConfigured) {
        syncNow(false);
      }
    },
    [state.orders, isOnline, syncNow]
  );

  const removeOrderEvidence = useCallback(
    async (orderId: string) => {
      const existing = state.orders.find((o) => o.id === orderId);
      if (!existing) return;

      const updated: Order = {
        ...existing,
        evidenceUri: undefined,
        evidenceUrl: undefined,
        synced: false,
        syncStatus: 'PENDING',
        updatedAt: new Date().toISOString(),
      };

      dispatch({ type: 'UPDATE_ORDER', payload: updated });
      await sqliteOrderRepository.updateOrder(updated);
      hapticImpact('light');

      if (isOnline && isFirebaseConfigured) {
        syncNow(false);
      }
    },
    [state.orders, isOnline, syncNow]
  );

  const loadDemoOrders = useCallback(async (demoOrders: Order[]) => {
    if (user?.role !== 'ADMIN') {
      hapticNotification('error');
      return;
    }
    const normalized = demoOrders.map((ord) => ({
      ...ord,
      userId: ord.userId || user?.id,
      synced: false,
      syncStatus: 'PENDING' as const,
      updatedAt: new Date().toISOString(),
    }));
    dispatch({ type: 'SET_ORDERS', payload: normalized });
    await sqliteOrderRepository.clearAllOrders();
    for (const ord of normalized) {
      await sqliteOrderRepository.createOrder(ord);
    }
    hapticNotification('success');
  }, [user?.id, user?.role]);

  const deleteOrder = useCallback(
    async (id: string) => {
      if (user?.role !== 'ADMIN') {
        hapticNotification('error');
        return;
      }
      dispatch({ type: 'DELETE_ORDER', payload: { id } });
      await sqliteOrderRepository.deleteOrder(id);
      hapticNotification('warning');

      if (isOnline && isFirebaseConfigured) {
        syncNow(false);
      }
    },
    [user?.role, isOnline, syncNow]
  );

  const clearAllOrders = useCallback(async () => {
    if (user?.role !== 'ADMIN') {
      hapticNotification('error');
      return;
    }
    dispatch({ type: 'SET_ORDERS', payload: [] });
    await sqliteOrderRepository.clearAllOrders();
    hapticImpact('heavy');
  }, [user?.role]);

  const setFilter = useCallback((newFilter: Partial<OrderFilter>) => {
    dispatch({ type: 'SET_FILTER', payload: newFilter });
  }, []);

  const resetFilters = useCallback(() => {
    dispatch({ type: 'RESET_FILTERS' });
  }, []);

  const getOrderById = useCallback(
    (id: string): Order | undefined => {
      return state.orders.find((order) => order.id === id);
    },
    [state.orders]
  );

  return (
    <OrderContext.Provider
      value={{
        state,
        orders: enrichedOrders,
        filteredOrders,
        statistics,
        routeLoad,
        filter: state.filter,
        isLoading,
        isOnline,
        isSyncing,
        pendingSyncCount,
        lastSyncAt,
        lastSyncError,
        isCloudConfigured: isFirebaseConfigured,
        getOrdersForUser,
        getOrdersByAuthenticatedUser,
        getStatisticsForUser,
        getRouteLoadForUser,
        addOrder,
        updateOrder,
        changeStatus,
        updateOrderStatus,
        updateOrderLocation,
        attachOrderEvidence,
        removeOrderEvidence,
        loadDemoOrders,
        deleteOrder,
        clearAllOrders,
        syncNow,
        setFilter,
        resetFilters,
        getOrderById,
      }}
    >
      {children}
    </OrderContext.Provider>
  );
};

export const useOrders = (): OrderContextType => {
  const context = useContext(OrderContext);
  if (!context) {
    throw new Error('useOrders debe utilizarse dentro de un OrderProvider');
  }
  return context;
};
