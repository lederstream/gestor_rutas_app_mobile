import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Alert,
  Modal,
  Linking,
  Dimensions,
  Platform,
  TextInput,
  AppState,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useOrders } from '../context/OrderContext';
import { useCustomers } from '../context/CustomerContext';
import { useProducts } from '../context/ProductContext';
import { Product } from '../models/Product';
import { Order, OrderItem, PaymentMethod, ProductCategory } from '../models/Order';
import { COLORS, SPACING, RADIUS, TOUCH_TARGET } from '../utils/constants';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { hapticImpact, hapticNotification, hapticSelection } from '../utils/haptics';
import { LocationPickerModal } from '../components/common/LocationPickerModal';
import { FloatingBottomDock } from '../components/common/FloatingBottomDock';
import { SyncStatusBar } from '../presentation/components/SyncStatusBar';
import { ClientCartModal } from '../presentation/components/ClientCartModal';
import { TourAnchor } from '../presentation/components/TourAnchor';
import { useOnboardingTour } from '../presentation/context/OnboardingTourContext';
import { CLIENT_TOUR_STEPS } from '../presentation/constants/tourSteps';
import { buildTelUrl, buildWhatsAppUrl } from '../utils/security';
import { analyticsService } from '../infrastructure/services/analyticsService';
import { planCartDispatch } from '../domain/services/dispatchEngine';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - 44) / 2;

type ClientTab = 'CATALOG' | 'ORDERS' | 'ORDER' | 'HISTORY';
type OrdersFilter = 'ALL' | 'ACTIVE' | 'HISTORY';

interface Props {
  navigation: any;
  route?: any;
}

export const ClientHomeScreen: React.FC<Props> = ({ navigation, route }) => {
  const { user, accounts, updateProfile } = useAuth();
  const {
    orders,
    addOrder,
    updateOrder,
    updateOrderStatus,
    isOnline,
    isSyncing,
    pendingSyncCount,
    lastSyncAt,
    lastSyncError,
    isCloudConfigured,
    syncNow,
  } = useOrders();
  const { products } = useProducts();
  const { updateCustomer, getCustomerById } = useCustomers();
  const { startTourIfFirstTime, replayNonce } = useOnboardingTour();
  const catalogScrollRef = useRef<ScrollView>(null);

  // Pestaña activa del portal del cliente (Catálogo o Mis Pedidos)
  const [currentTab, setCurrentTab] = useState<ClientTab>('CATALOG');
  // Sub-filtro para Mis Pedidos ('ALL' | 'ACTIVE' | 'HISTORY')
  const [ordersFilter, setOrdersFilter] = useState<OrdersFilter>('ALL');

  useFocusEffect(
    useCallback(() => {
      if (currentTab === 'CATALOG') {
        startTourIfFirstTime('client_home', CLIENT_TOUR_STEPS, () => {
          catalogScrollRef.current?.scrollTo({ y: 0, animated: false });
        });
      }
    }, [currentTab, replayNonce, startTourIfFirstTime])
  );

  useEffect(() => {
    if (route?.params?.tab) {
      if (route.params.tab === 'ORDER' || route.params.tab === 'ORDERS') {
        setCurrentTab('ORDERS');
        setOrdersFilter('ALL');
      } else if (route.params.tab === 'HISTORY') {
        setCurrentTab('ORDERS');
        setOrdersFilter('HISTORY');
      } else {
        setCurrentTab('CATALOG');
      }
    }
  }, [route?.params?.tab]);

  // Filtro de categoría y buscador en catálogo
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Carrito de compras Multi-Producto: { [productId]: cantidad } (persistido en AsyncStorage)
  const [cart, setCart] = useState<Record<string, number>>({});
  const cartHydratedRef = useRef(false);
  const [isCartModalVisible, setIsCartModalVisible] = useState(false);
  const [cartPaymentMethod, setCartPaymentMethod] = useState<PaymentMethod>('CASH');
  const [cartCashGiven, setCartCashGiven] = useState<string>('');
  const [cartEvidenceUri, setCartEvidenceUri] = useState<string | undefined>(undefined);
  const [orderNotes, setOrderNotes] = useState('');

  // Cargar carrito guardado del cliente para evitar pérdida al cerrar la app
  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    const key = `@gestor_rutas_cart_${user.id}`;
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (!active) return;
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              setCart(parsed);
            }
          } catch {
            // ignorar caché corrupta
          }
        }
        cartHydratedRef.current = true;
      })
      .catch(() => {
        cartHydratedRef.current = true;
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Guardar carrito automáticamente cuando cambie
  useEffect(() => {
    if (!user?.id || !cartHydratedRef.current) return;
    const key = `@gestor_rutas_cart_${user.id}`;
    AsyncStorage.setItem(key, JSON.stringify(cart)).catch(() => {});
  }, [cart, user?.id]);

  // Telemetría real de sesión (inicio, duración y pantalla de salida)
  useEffect(() => {
    analyticsService.startNewSession(user?.id, 'Catálogo', user?.district);
    let prevState = AppState.currentState;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (prevState === 'active' && (nextState === 'background' || nextState === 'inactive')) {
        void analyticsService.endCurrentSession(user?.id, user?.district);
      } else if (
        (prevState === 'background' || prevState === 'inactive') &&
        nextState === 'active'
      ) {
        analyticsService.startNewSession(user?.id, currentTab === 'CATALOG' ? 'Catálogo' : 'Mis Pedidos', user?.district);
      }
      prevState = nextState;
    });
    return () => {
      sub.remove();
      void analyticsService.endCurrentSession(user?.id, user?.district);
    };
  }, [user?.id, user?.district]);

  // Identificador del pedido activo enfocado en el rastreador
  const [selectedActiveOrderId, setSelectedActiveOrderId] = useState<string | null>(null);

  // Modal para fijar PIN GPS en el mapa
  const [isMapModalVisible, setIsMapModalVisible] = useState(false);

  // Categorías del catálogo
  const categories = [
    { key: 'ALL', label: 'Todos' },
    { key: 'WATER', label: 'Agua' },
    { key: 'GAS', label: 'Gas GLP' },
    { key: 'BAKERY', label: 'Panadería' },
    { key: 'CLEANING', label: 'Limpieza' },
  ];

  // Productos filtrados según categoría y texto buscado
  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) return false;
      if (q && !p.name.toLowerCase().includes(q) && !(p.unit || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [products, selectedCategory, searchQuery]);

  // Registrar selección de rubro del cliente para analítica de interés
  useEffect(() => {
    if (selectedCategory === 'ALL') return;
    void analyticsService.trackEvent({
      userId: user?.id,
      eventType: 'category_tap',
      screen: 'Catálogo',
      category: selectedCategory,
      district: user?.district,
    });
  }, [selectedCategory, user?.id, user?.district]);

  // Registrar búsquedas del cliente (incluyendo búsquedas sin resultados para detectar demanda insatisfecha)
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) return;
    const timer = setTimeout(() => {
      void analyticsService.trackEvent({
        userId: user?.id,
        eventType: 'product_search',
        screen: 'Catálogo',
        searchQuery: q,
        zeroResults: filteredProducts.length === 0,
        district: user?.district,
      });
    }, 850);
    return () => clearTimeout(timer);
  }, [searchQuery, filteredProducts.length, user?.id, user?.district]);

  // Productos sugeridos para compra rápida en la primera visita
  const featuredProducts = useMemo(() => {
    const water = products.find((p) => p.category === 'WATER');
    const gas = products.find((p) => p.category === 'GAS');
    return [water, gas].filter((p): p is Product => Boolean(p));
  }, [products]);

  // Sugerencias de complemento dentro del carrito (productos de rubros complementarios aún no agregados)
  const suggestedComplements = useMemo(() => {
    const inCartIds = new Set(Object.keys(cart).filter((id) => cart[id] > 0));
    const inCartCategories = new Set(
      products.filter((p) => inCartIds.has(p.id)).map((p) => p.category)
    );
    const preferredOrder = products.filter(
      (p) => !inCartIds.has(p.id) && !inCartCategories.has(p.category)
    );
    const fallback = products.filter((p) => !inCartIds.has(p.id));
    return (preferredOrder.length > 0 ? preferredOrder : fallback).slice(0, 2);
  }, [cart, products]);

  // Indicador de horario de atención (07:00 - 21:00)
  const currentHour = new Date().getHours();
  const isStoreOpenNow = currentHour >= 7 && currentHour < 21;

  // Métricas del carrito en tiempo real
  const totalCartItems = useMemo(() => {
    return Object.values(cart).reduce((sum, q) => sum + q, 0);
  }, [cart]);

  const totalCartAmount = useMemo(() => {
    return Object.entries(cart).reduce((sum, [id, qty]) => {
      const prod = products.find((p) => p.id === id);
      return sum + (prod ? prod.price * qty : 0);
    }, 0);
  }, [cart, products]);

  // Lista detallada de artículos en el carrito
  const cartItemsList = useMemo(() => {
    return Object.entries(cart)
      .filter(([_, qty]) => qty > 0)
      .map(([id, qty]) => {
        const prod = products.find((p) => p.id === id);
        return {
          product: prod,
          quantity: qty,
          subtotal: prod ? prod.price * qty : 0,
        };
      })
      .filter(
        (item): item is { product: Product; quantity: number; subtotal: number } =>
          Boolean(item.product)
      );
  }, [cart, products]);

  // Pedidos activos del cliente (aislamiento estricto por UID / customerId)
  const activeOrders = useMemo(() => {
    if (!user) return [];
    return orders.filter(
      (o) =>
        (o.userId === user.id ||
          (user.customerId && o.customerId === user.customerId)) &&
        (o.status === 'PENDING' || o.status === 'IN_TRANSIT')
    );
  }, [orders, user]);

  // Pedido activo enfocado actualmente en el rastreador
  const activeOrder = useMemo(() => {
    if (activeOrders.length === 0) return null;
    if (selectedActiveOrderId) {
      const found = activeOrders.find((o) => o.id === selectedActiveOrderId);
      if (found) return found;
    }
    return activeOrders[0];
  }, [activeOrders, selectedActiveOrderId]);

  // Conteo de artículos en carrito por categoría
  const cartItemsCountByCategory = useMemo(() => {
    const counts: Record<string, number> = {};
    cartItemsList.forEach((item) => {
      const cat = item.product?.category || 'GENERAL';
      counts[cat] = (counts[cat] || 0) + item.quantity;
    });
    return counts;
  }, [cartItemsList]);

  // Planificación inteligente de despacho usando flota real sincronizada, reglas de seguridad y capacidad en kg
  const cartGroupedByCategory = useMemo(() => {
    return planCartDispatch({
      cartItems: cartItemsList,
      drivers: accounts,
      allOrders: orders,
      catalog: products,
      targetDistrict: user?.district,
    });
  }, [cartItemsList, accounts, orders, products, user?.district]);

  // Historial de compras anteriores del usuario autenticado (aislamiento estricto)
  const pastOrders = useMemo(() => {
    if (!user) return [];
    return orders.filter(
      (o) =>
        (o.userId === user.id ||
          (user.customerId && o.customerId === user.customerId)) &&
        (o.status === 'DELIVERED' || o.status === 'CANCELLED')
    );
  }, [orders, user]);

  // Vuelto estimado en vivo para pago en efectivo dentro del carrito
  const estimatedCartChange = useMemo(() => {
    if (cartPaymentMethod !== 'CASH') return 0;
    if (!cartCashGiven || cartCashGiven === 'EXACT') return 0;
    const paid = parseFloat(cartCashGiven);
    if (isNaN(paid) || paid <= totalCartAmount) return 0;
    return paid - totalCartAmount;
  }, [cartPaymentMethod, cartCashGiven, totalCartAmount]);

  // Denominaciones rápidas relevantes según el total del carrito
  const quickCashDenominations = useMemo(() => {
    const candidates = [20, 50, 100, 200];
    const filtered = candidates.filter((d) => d > totalCartAmount);
    return filtered.slice(0, 2);
  }, [totalCartAmount]);

  // Teléfono real del repartidor asignado al pedido activo (desde directorio sincronizado)
  const assignedDriverPhone = useMemo(() => {
    if (!activeOrder) return '';
    const driverLabel = (activeOrder.driverAssigned || '').toLowerCase();
    const byName = accounts.find(
      (acc) => acc.role === 'DISTRIBUTOR' && driverLabel.includes(acc.name.toLowerCase())
    );
    if (byName?.phone) return byName.phone;
    const byCategory = accounts.find(
      (acc) => acc.role === 'DISTRIBUTOR' && acc.specialtyCategory === activeOrder.category
    );
    if (byCategory?.phone) return byCategory.phone;
    return accounts.find((acc) => acc.role === 'DISTRIBUTOR')?.phone || '';
  }, [activeOrder, accounts]);

  // Agregar al carrito (SIN BORRADO: se guarda en su respectivo camión especializado)
  const handleAddToCart = (productId: string) => {
    const targetProduct = products.find((p) => p.id === productId);
    if (!targetProduct) return;

    hapticImpact('light');
    setCart((prev) => ({
      ...prev,
      [productId]: (prev[productId] || 0) + 1,
    }));

    void analyticsService.trackEvent({
      userId: user?.id,
      eventType: 'add_to_cart',
      screen: 'Catálogo',
      category: targetProduct.category,
      productName: targetProduct.name,
      amount: targetProduct.price,
      district: user?.district,
    });
  };

  const handleOpenCartModal = () => {
    hapticImpact('medium');
    setIsCartModalVisible(true);
    analyticsService.setCurrentScreen('Resumen de Carrito', user?.id);
    void analyticsService.trackEvent({
      userId: user?.id,
      eventType: 'checkout_opened',
      screen: 'Resumen de Carrito',
      amount: totalCartAmount,
      paymentMethod: cartPaymentMethod,
      district: user?.district,
    });
  };

  const handleCloseCartModalWithoutOrder = () => {
    setIsCartModalVisible(false);
    if (totalCartItems > 0) {
      const reason =
        cartPaymentMethod === 'YAPE_PLIN' && !cartEvidenceUri
          ? 'Fricción al subir comprobante Yape/Plin'
          : user?.hasConfirmedPin === false
          ? 'Dirección sin PIN confirmado en mapa'
          : 'Cierre rápido sin completar datos';
      void analyticsService.trackEvent({
        userId: user?.id,
        eventType: 'checkout_abandoned',
        screen: 'Resumen de Carrito',
        category: cartItemsList[0]?.product.category,
        productName: cartItemsList[0]?.product.name,
        amount: totalCartAmount,
        paymentMethod: cartPaymentMethod,
        reason,
        durationSec: analyticsService.getSessionDurationSec(),
        district: user?.district,
      });
    }
  };

  const handleUpdateCartQuantity = (productId: string, delta: number) => {
    hapticSelection();
    setCart((prev) => {
      const current = prev[productId] || 0;
      const next = current + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: next };
    });
  };

  // Enviar pedido consolidado multi-producto (sin bloqueos bruscos si ya tiene dirección)
  const handleConfirmCartOrder = () => {
    if (cartItemsList.length === 0 || !user) return;

    hapticImpact('heavy');

    const createdCodes: string[] = [];

    // Generar un pedido independiente por cada categoría / vehículo especializado
    cartGroupedByCategory.forEach((group, idx) => {
      const newCode = `PED-${Math.floor(1000 + Math.random() * 9000)}`;
      createdCodes.push(newCode);

      const orderItems: OrderItem[] = group.items.map(({ product, quantity }) => ({
        id: `item-${Date.now()}-${idx}-${product.id}`,
        name: product.name,
        quantity,
        unitPrice: product.price,
        unit: product.unit,
      }));

      // Envases entregados según rubro
      let delivContainers = 0;
      if (group.category === 'WATER') {
        delivContainers = group.items.reduce(
          (sum, i) => sum + (i.product.name.toLowerCase().includes('20l') ? i.quantity : 0),
          0
        );
      } else if (group.category === 'GAS') {
        delivContainers = group.items.reduce((sum, i) => sum + i.quantity, 0);
      }

      const order: Order = {
        id: `ord-${Date.now()}-${idx}`,
        orderCode: newCode,
        userId: user.id,
        customerId: user.customerId,
        customerName: user.name,
        customerPhone: user.phone,
        deliveryAddress: user.deliveryAddress || 'Dirección registrada',
        district: user.district || 'Tacna',
        addressReference: user.addressReference,
        latitude: user.latitude || -18.0139,
        longitude: user.longitude || -70.2519,
        category: group.category,
        items: orderItems,
        totalAmount: group.totalAmount,
        paymentMethod: cartPaymentMethod,
        paymentStatus: 'PENDING',
        amountPaid:
          cartPaymentMethod === 'CASH'
            ? cartCashGiven === 'EXACT'
              ? group.totalAmount
              : cartCashGiven && parseFloat(cartCashGiven) >= group.totalAmount
              ? parseFloat(cartCashGiven)
              : undefined
            : undefined,
        changeDue:
          cartPaymentMethod === 'CASH'
            ? cartCashGiven === 'EXACT'
              ? 0
              : cartCashGiven && parseFloat(cartCashGiven) > group.totalAmount
              ? parseFloat(cartCashGiven) - group.totalAmount
              : undefined
            : undefined,
        priority: 'NORMAL',
        status: 'PENDING',
        driverAssigned: group.driverName || undefined,
        deliveredContainers: delivContainers > 0 ? delivContainers : undefined,
        returnedContainers: 0,
        notes: orderNotes.trim() || undefined,
        evidenceUri: cartPaymentMethod === 'YAPE_PLIN' ? cartEvidenceUri : undefined,
        createdAt: new Date().toISOString(),
      };

      addOrder(order);

      void analyticsService.trackEvent({
        userId: user.id,
        eventType: 'order_completed',
        screen: 'Resumen de Carrito',
        category: group.category,
        productName: group.items[0]?.product.name,
        amount: group.totalAmount,
        durationSec: analyticsService.getSessionDurationSec(),
        paymentMethod: cartPaymentMethod,
        district: user.district || 'Tacna',
      });
    });

    hapticNotification('success');

    // Limpiar carrito y cerrar modal
    setCart({});
    setIsCartModalVisible(false);
    setOrderNotes('');
    setCartCashGiven('');
    setCartEvidenceUri(undefined);

    // Conmutar a la vista de Pedidos
    setCurrentTab('ORDERS');
    setOrdersFilter('ALL');

    if (cartGroupedByCategory.length > 1) {
      Alert.alert(
        '¡Pedidos confirmados!',
        `Generamos ${cartGroupedByCategory.length} envíos separados (${createdCodes.join(
          ', '
        )}) para cuidar cada rubro.\n\nPuedes seguir el estado de ambos desde aquí.`
      );
    } else {
      Alert.alert(
        '¡Pedido confirmado!',
        `Recibimos tu pedido ${createdCodes[0]} por ${formatCurrency(
          totalCartAmount
        )}. Te avisaremos apenas salga a reparto.`
      );
    }
  };

  // Guardar ubicación GPS seleccionada en el mapa
  const handleSelectGpsLocation = async (coords: { latitude: number; longitude: number }) => {
    setIsMapModalVisible(false);
    hapticImpact('medium');

    const res = await updateProfile({
      latitude: coords.latitude,
      longitude: coords.longitude,
      hasConfirmedPin: true,
    });

    if (user?.customerId) {
      const existing = getCustomerById(user.customerId);
      if (existing) {
        updateCustomer({
          ...existing,
          latitude: coords.latitude,
          longitude: coords.longitude,
        });
      }
    }

    if (res.success) {
      Alert.alert(
        'Ubicación confirmada',
        'Tu punto de entrega quedó guardado en el mapa.'
      );
    }
  };

  // Cargar pedido anterior al carrito para revisar y confirmar con seguridad (sin disparos accidentales)
  const handleRepeatPastOrder = (pastOrder: Order) => {
    if (!user) return;
    hapticImpact('medium');

    const nextCart: Record<string, number> = {};
    pastOrder.items.forEach((item) => {
      const matched = products.find(
        (p) => p.name.trim().toLowerCase() === item.name.trim().toLowerCase()
      );
      if (matched) {
        nextCart[matched.id] = (nextCart[matched.id] || 0) + item.quantity;
      }
    });

    if (Object.keys(nextCart).length === 0) {
      Alert.alert(
        'Productos no disponibles',
        'Algunos productos de ese pedido ya no están en el catálogo actual.'
      );
      return;
    }

    setCart(nextCart);
    setCartPaymentMethod(pastOrder.paymentMethod === 'YAPE_PLIN' ? 'YAPE_PLIN' : 'CASH');
    setCurrentTab('CATALOG');
    setIsCartModalVisible(true);
  };

  const handleCallDriver = () => {
    const telUrl = buildTelUrl(assignedDriverPhone);
    if (!telUrl) {
      Alert.alert('Contacto no disponible', 'El teléfono del repartidor aún no está registrado.');
      return;
    }
    Linking.openURL(telUrl).catch(() => {});
  };

  const handleWhatsAppDriver = () => {
    const waUrl = buildWhatsAppUrl(
      assignedDriverPhone,
      `Hola, soy ${user?.name || 'cliente'}. Consulto por mi pedido ${activeOrder?.orderCode || ''}.`
    );
    if (!waUrl) {
      Alert.alert('WhatsApp no disponible', 'El teléfono del repartidor aún no está registrado.');
      return;
    }
    Linking.openURL(waUrl).catch(() => {});
  };

  const handleCancelPendingOrder = (targetOrder: Order) => {
    Alert.alert(
      'Cancelar pedido',
      `¿Seguro que deseas cancelar tu pedido ${targetOrder.orderCode}? Aún no ha salido a reparto.`,
      [
        { text: 'Mantener', style: 'cancel' },
        {
          text: 'Sí, cancelar',
          style: 'destructive',
          onPress: () => {
            hapticNotification('warning');
            updateOrderStatus(targetOrder.id, 'CANCELLED');
            void analyticsService.trackEvent({
              userId: user?.id,
              eventType: 'order_cancelled',
              screen: 'Mis Pedidos',
              category: targetOrder.category,
              amount: targetOrder.totalAmount,
              district: targetOrder.district,
            });
          },
        },
      ]
    );
  };

  const handleRatePastOrder = (pastOrder: Order, stars: number) => {
    hapticSelection();
    updateOrder({
      ...pastOrder,
      rating: stars,
    });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.surface} />

      {/* CABECERA PRINCIPAL: IDENTIDAD, HORARIO Y ACCESO A FIJAR PIN */}
      <View style={styles.topHeader}>
        <View style={styles.headerInfoCol}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Text style={styles.welcomeGreeting} numberOfLines={1}>
              Hola, {user?.name}
            </Text>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                backgroundColor: isStoreOpenNow ? '#ECFDF5' : '#FFFBEB',
                borderWidth: 1,
                borderColor: isStoreOpenNow ? '#A7F3D0' : '#FDE68A',
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 999,
              }}
            >
              <View
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: isStoreOpenNow ? '#10B981' : '#F59E0B',
                }}
              />
              <Text
                style={{
                  fontSize: 10.5,
                  fontWeight: '700',
                  color: isStoreOpenNow ? '#065F46' : '#92400E',
                }}
              >
                {isStoreOpenNow ? 'Abierto · ~20 min' : 'Abre 07:00'}
              </Text>
            </View>
          </View>
          <TourAnchor id="client-address" style={{ alignSelf: 'flex-start' }}>
            <TouchableOpacity
              style={styles.addressClickRow}
              onPress={() => setIsMapModalVisible(true)}
              activeOpacity={0.75}
            >
              <Ionicons name="location-sharp" size={14} color={COLORS.primary} />
              <Text style={styles.addressLine} numberOfLines={1}>
                {user?.deliveryAddress || 'Tacna Centro'}
              </Text>
              <View style={styles.gpsPillTag}>
                <Ionicons
                  name={user?.hasConfirmedPin ? 'checkmark-circle' : 'locate-outline'}
                  size={11}
                  color={user?.hasConfirmedPin ? '#059669' : COLORS.primary}
                />
                <Text
                  style={[
                    styles.gpsPillTagText,
                    user?.hasConfirmedPin && { color: '#059669' },
                  ]}
                >
                  {user?.hasConfirmedPin ? 'PIN exacto' : 'Ubicar puerta'}
                </Text>
              </View>
            </TouchableOpacity>
          </TourAnchor>
        </View>
      </View>

      {/* VISTA 1: CATÁLOGO EN CUADRÍCULA 2X2 CON CARRITO MULTI-PRODUCTO */}
      {currentTab === 'CATALOG' && (
        <ScrollView
          ref={catalogScrollRef}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Buscador rápido de productos */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: COLORS.surface,
              borderWidth: 1,
              borderColor: COLORS.border,
              borderRadius: RADIUS.md,
              paddingHorizontal: 12,
              height: 44,
              marginBottom: SPACING.md,
              gap: 8,
            }}
          >
            <Ionicons name="search-outline" size={18} color={COLORS.textMuted} />
            <TextInput
              style={{ flex: 1, fontSize: 14, color: COLORS.textPrimary }}
              placeholder="Buscar agua, gas, pan, limpieza..."
              placeholderTextColor={COLORS.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
              maxLength={60}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          {/* Tarjeta inductiva en 1 toque: Repetir último pedido o Pedidos rápidos (primera visita) */}
          {!searchQuery && activeOrders.length === 0 && pastOrders.length > 0 && (
            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: '#EFF6FF',
                borderWidth: 1,
                borderColor: '#BFDBFE',
                borderRadius: RADIUS.lg,
                padding: 12,
                marginBottom: SPACING.md,
                gap: 10,
              }}
              onPress={() => handleRepeatPastOrder(pastOrders[0])}
              activeOpacity={0.85}
            >
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  backgroundColor: COLORS.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="refresh" size={18} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13.5, fontWeight: '800', color: COLORS.textPrimary }}>
                  Repetir tu último pedido
                </Text>
                <Text style={{ fontSize: 11.5, color: COLORS.textSecondary }} numberOfLines={1}>
                  {pastOrders[0].items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                </Text>
              </View>
              <View
                style={{
                  backgroundColor: COLORS.primary,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: RADIUS.sm,
                }}
              >
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#FFFFFF' }}>
                  Pedir
                </Text>
              </View>
            </TouchableOpacity>
          )}

          {!searchQuery && activeOrders.length === 0 && pastOrders.length === 0 && featuredProducts.length > 0 && (
            <View
              style={{
                backgroundColor: '#F0F9FF',
                borderWidth: 1,
                borderColor: '#BAE6FD',
                borderRadius: RADIUS.lg,
                padding: 12,
                marginBottom: SPACING.md,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="flash" size={15} color="#0284C7" />
                  <Text style={{ fontSize: 13, fontWeight: '800', color: '#0369A1' }}>
                    Más pedidos · Entrega ~20 min
                  </Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {featuredProducts.map((fp) => (
                  <TouchableOpacity
                    key={fp.id}
                    style={{
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      backgroundColor: '#FFFFFF',
                      borderWidth: 1,
                      borderColor: '#E0F2FE',
                      borderRadius: RADIUS.md,
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                      gap: 6,
                    }}
                    onPress={() => handleAddToCart(fp.id)}
                    activeOpacity={0.85}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 11.5, fontWeight: '700', color: COLORS.textPrimary }} numberOfLines={1}>
                        {fp.name}
                      </Text>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: COLORS.primary }}>
                        {formatCurrency(fp.price)}
                      </Text>
                    </View>
                    <Ionicons name="add-circle" size={22} color={COLORS.primary} />
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
          {/* Banner compacto si hay entrega en curso */}
          {activeOrders.length > 0 && (
            <TouchableOpacity
              style={styles.activeOrderBannerCompact}
              onPress={() => {
                hapticSelection();
                setCurrentTab('ORDERS');
                setOrdersFilter('ACTIVE');
              }}
              activeOpacity={0.85}
            >
              <View style={styles.pulseDot} />
              <View style={{ flex: 1 }}>
                <Text style={styles.activeOrderBannerCompactTitle}>
                  {activeOrders.length > 1
                    ? `${activeOrders.length} pedidos en camino`
                    : activeOrder?.status === 'IN_TRANSIT'
                    ? 'Tu pedido viene en camino'
                    : 'Pedido en preparación'}
                </Text>
                <Text style={styles.activeOrderBannerCompactSub}>
                  {activeOrders.length > 1
                    ? `${activeOrders.map((o) => o.orderCode).join(', ')} • Toca para seguir`
                    : `${activeOrder?.orderCode} • Toca para ver estado`}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={COLORS.primary} />
            </TouchableOpacity>
          )}

          {/* Selector de rubros */}
          <View style={styles.bentoHubContainer}>
            <View
              style={[
                styles.bentoHubHeader,
                { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
              ]}
            >
              <Text style={styles.bentoHubTitle}>¿Qué necesitas hoy?</Text>
              <TouchableOpacity
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  backgroundColor: '#EFF6FF',
                  borderWidth: 1,
                  borderColor: '#BFDBFE',
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 999,
                }}
                onPress={() => {
                  hapticSelection();
                  navigation.navigate('CatalogRestScreen');
                }}
                activeOpacity={0.8}
              >
                <Ionicons name="sparkles-outline" size={13} color={COLORS.primary} />
                <Text style={{ fontSize: 11.5, fontWeight: '700', color: COLORS.primary }}>
                  Catálogo online
                </Text>
              </TouchableOpacity>
            </View>

            <TourAnchor id="client-categories">
              <View style={styles.bentoGrid}>
                {/* Tarjeta 1: Agua */}
                <TouchableOpacity
                  style={[
                    styles.bentoCard,
                    styles.bentoCardWater,
                    selectedCategory === 'WATER' && styles.bentoCardWaterActive,
                  ]}
                  onPress={() => {
                    hapticImpact('light');
                    setSelectedCategory(selectedCategory === 'WATER' ? 'ALL' : 'WATER');
                  }}
                  activeOpacity={0.85}
                >
                  <View style={styles.bentoCardTop}>
                    <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#DBEAFE', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="water" size={20} color="#0284C7" />
                    </View>
                    {cartItemsCountByCategory['WATER'] ? (
                      <View style={styles.bentoCartCountBadge}>
                        <Text style={styles.bentoCartCountText}>
                          {cartItemsCountByCategory['WATER']}
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.bentoEtaBadge}>
                        <Text style={styles.bentoEtaText}>~20 min</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.bentoCardName}>Agua</Text>
                  <Text style={styles.bentoCardDesc}>Bidones y cajas</Text>
                </TouchableOpacity>

                {/* Tarjeta 2: Gas GLP */}
                <TouchableOpacity
                  style={[
                    styles.bentoCard,
                    styles.bentoCardGas,
                    selectedCategory === 'GAS' && styles.bentoCardGasActive,
                  ]}
                  onPress={() => {
                    hapticImpact('light');
                    setSelectedCategory(selectedCategory === 'GAS' ? 'ALL' : 'GAS');
                  }}
                  activeOpacity={0.85}
                >
                  <View style={styles.bentoCardTop}>
                    <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#FFEDD5', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="flame" size={20} color="#EA580C" />
                    </View>
                    {cartItemsCountByCategory['GAS'] ? (
                      <View style={[styles.bentoCartCountBadge, { backgroundColor: '#EA580C' }]}>
                        <Text style={styles.bentoCartCountText}>
                          {cartItemsCountByCategory['GAS']}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.bentoCardName}>Gas GLP</Text>
                  <Text style={styles.bentoCardDesc}>Balones 10kg y 45kg</Text>
                </TouchableOpacity>

                {/* Tarjeta 3: Panadería */}
                <TouchableOpacity
                  style={[
                    styles.bentoCard,
                    styles.bentoCardBakery,
                    selectedCategory === 'BAKERY' && styles.bentoCardBakeryActive,
                  ]}
                  onPress={() => {
                    hapticImpact('light');
                    setSelectedCategory(selectedCategory === 'BAKERY' ? 'ALL' : 'BAKERY');
                  }}
                  activeOpacity={0.85}
                >
                  <View style={styles.bentoCardTop}>
                    <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#FEF3C7', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="restaurant" size={19} color="#D97706" />
                    </View>
                    {cartItemsCountByCategory['BAKERY'] ? (
                      <View style={[styles.bentoCartCountBadge, { backgroundColor: '#D97706' }]}>
                        <Text style={styles.bentoCartCountText}>
                          {cartItemsCountByCategory['BAKERY']}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.bentoCardName}>Panadería</Text>
                  <Text style={styles.bentoCardDesc}>Horneado del día</Text>
                </TouchableOpacity>

                {/* Tarjeta 4: Limpieza */}
                <TouchableOpacity
                  style={[
                    styles.bentoCard,
                    styles.bentoCardCleaning,
                    selectedCategory === 'CLEANING' && styles.bentoCardCleaningActive,
                  ]}
                  onPress={() => {
                    hapticImpact('light');
                    setSelectedCategory(selectedCategory === 'CLEANING' ? 'ALL' : 'CLEANING');
                  }}
                  activeOpacity={0.85}
                >
                  <View style={styles.bentoCardTop}>
                    <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#D1FAE5', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="sparkles" size={19} color="#059669" />
                    </View>
                    {cartItemsCountByCategory['CLEANING'] ? (
                      <View style={[styles.bentoCartCountBadge, { backgroundColor: '#059669' }]}>
                        <Text style={styles.bentoCartCountText}>
                          {cartItemsCountByCategory['CLEANING']}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.bentoCardName}>Limpieza</Text>
                  <Text style={styles.bentoCardDesc}>Hogar y desinfección</Text>
                </TouchableOpacity>
            </View>
            </TourAnchor>

            {/* Botón para limpiar filtro activo */}
            {selectedCategory !== 'ALL' && (
              <TouchableOpacity
                style={styles.bentoResetPill}
                onPress={() => {
                  hapticSelection();
                  setSelectedCategory('ALL');
                }}
                activeOpacity={0.8}
              >
                <Ionicons name="apps" size={14} color={COLORS.primary} />
                <Text style={styles.bentoResetPillText}>
                  {categories.find((c) => c.key === selectedCategory)?.label} • Ver todos
                </Text>
                <Ionicons name="close-circle" size={15} color={COLORS.primary} />
              </TouchableOpacity>
            )}
          </View>

          {/* Cuadrícula 2 Columnas de Productos */}
          <View style={styles.gridContainer}>
            {filteredProducts.map((product, index) => {
              const catVisual =
                product.category === 'WATER'
                  ? { icon: 'water' as const, color: '#2563EB', bg: '#EFF6FF' }
                  : product.category === 'GAS'
                  ? { icon: 'flame' as const, color: '#EA580C', bg: '#FFF7ED' }
                  : product.category === 'BAKERY'
                  ? { icon: 'restaurant' as const, color: '#D97706', bg: '#FFFBEB' }
                  : { icon: 'sparkles' as const, color: '#059669', bg: '#ECFDF5' };

              const qtyInCart = cart[product.id] || 0;

              const productCard = (
                <View style={styles.gridCard}>
                  <View style={styles.cardEmojiHeader}>
                    <View
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        backgroundColor: catVisual.bg,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Ionicons name={catVisual.icon} size={18} color={catVisual.color} />
                    </View>
                    <View style={styles.unitPill}>
                      <Text style={styles.unitPillText}>{product.unit || 'Unidad'}</Text>
                    </View>
                  </View>

                  <Text style={styles.gridProductName} numberOfLines={2}>
                    {product.name}
                  </Text>

                  <View style={styles.gridBottomRow}>
                    <Text style={styles.gridPriceText}>{formatCurrency(product.price)}</Text>

                    {/* Selector de cantidad o botón de agregar */}
                    {qtyInCart === 0 ? (
                      <TouchableOpacity
                        style={styles.gridAddBtn}
                        onPress={() => handleAddToCart(product.id)}
                        activeOpacity={0.85}
                      >
                        <Ionicons name="add" size={18} color="#FFFFFF" />
                        <Text style={styles.gridAddBtnText}>Pedir</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.gridStepperGroup}>
                        <TouchableOpacity
                          style={styles.gridStepperBtn}
                          onPress={() => handleUpdateCartQuantity(product.id, -1)}
                        >
                          <Ionicons name="remove" size={14} color={COLORS.primary} />
                        </TouchableOpacity>
                        <Text style={styles.gridStepperValue}>{qtyInCart}</Text>
                        <TouchableOpacity
                          style={styles.gridStepperBtn}
                          onPress={() => handleUpdateCartQuantity(product.id, 1)}
                        >
                          <Ionicons name="add" size={14} color={COLORS.primary} />
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                </View>
              );

              if (index === 0) {
                return (
                  <TourAnchor key={product.id} id="client-products">
                    {productCard}
                  </TourAnchor>
                );
              }

              return <React.Fragment key={product.id}>{productCard}</React.Fragment>;
            })}
          </View>
        </ScrollView>
      )}

      {/* Vista de pedidos: despachos activos e historial */}
      {(currentTab === 'ORDERS' || currentTab === 'ORDER') && (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <SyncStatusBar
            isOnline={isOnline}
            isSyncing={isSyncing}
            pendingCount={pendingSyncCount}
            lastSyncAt={lastSyncAt}
            lastSyncError={lastSyncError}
            isCloudConfigured={isCloudConfigured}
            onSyncPress={() => syncNow(true)}
            hideWhenSynced
          />

          {/* Filtros de pedidos */}
          <View style={styles.ordersFilterBar}>
            <TouchableOpacity
              style={[
                styles.ordersFilterPill,
                ordersFilter === 'ALL' && styles.ordersFilterPillActive,
              ]}
              onPress={() => {
                hapticSelection();
                setOrdersFilter('ALL');
              }}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.ordersFilterPillText,
                  ordersFilter === 'ALL' && styles.ordersFilterPillTextActive,
                ]}
              >
                Todos
              </Text>
              <View
                style={[
                  styles.ordersFilterCountBadge,
                  ordersFilter === 'ALL' && styles.ordersFilterCountBadgeActive,
                ]}
              >
                <Text
                  style={[
                    styles.ordersFilterCountText,
                    ordersFilter === 'ALL' && styles.ordersFilterCountTextActive,
                  ]}
                >
                  {activeOrders.length + pastOrders.length}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.ordersFilterPill,
                ordersFilter === 'ACTIVE' && styles.ordersFilterPillActive,
              ]}
              onPress={() => {
                hapticSelection();
                setOrdersFilter('ACTIVE');
              }}
              activeOpacity={0.8}
            >
              <Ionicons
                name="bicycle"
                size={13}
                color={ordersFilter === 'ACTIVE' ? COLORS.primary : '#64748B'}
              />
              <Text
                style={[
                  styles.ordersFilterPillText,
                  ordersFilter === 'ACTIVE' && styles.ordersFilterPillTextActive,
                ]}
              >
                En Camino
              </Text>
              {activeOrders.length > 0 && (
                <View
                  style={[
                    styles.ordersFilterCountBadge,
                    { backgroundColor: COLORS.warning },
                  ]}
                >
                  <Text style={[styles.ordersFilterCountText, { color: '#FFFFFF' }]}>
                    {activeOrders.length}
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.ordersFilterPill,
                ordersFilter === 'HISTORY' && styles.ordersFilterPillActive,
              ]}
              onPress={() => {
                hapticSelection();
                setOrdersFilter('HISTORY');
              }}
              activeOpacity={0.8}
            >
              <Ionicons
                name="checkmark-circle"
                size={13}
                color={ordersFilter === 'HISTORY' ? COLORS.primary : '#64748B'}
              />
              <Text
                style={[
                  styles.ordersFilterPillText,
                  ordersFilter === 'HISTORY' && styles.ordersFilterPillTextActive,
                ]}
              >
                Recibidos
              </Text>
              <View
                style={[
                  styles.ordersFilterCountBadge,
                  ordersFilter === 'HISTORY' && styles.ordersFilterCountBadgeActive,
                ]}
              >
                <Text
                  style={[
                    styles.ordersFilterCountText,
                    ordersFilter === 'HISTORY' && styles.ordersFilterCountTextActive,
                  ]}
                >
                  {pastOrders.length}
                </Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* CASO: USUARIO TOTALMENTE NUEVO SIN PEDIDOS EN NINGÚN ESTADO */}
          {activeOrders.length === 0 && pastOrders.length === 0 && (
            <View style={styles.emptyStateCard}>
              <View style={styles.emptyStateIconCircle}>
                <Ionicons name="receipt-outline" size={38} color={COLORS.primary} />
              </View>
              <Text style={styles.emptyStateTitle}>Aún no tienes pedidos</Text>
              <Text style={styles.emptyStateSub}>
                Elige tus productos y recíbelos en tu puerta.
              </Text>
              <TouchableOpacity
                style={styles.goToCatalogBtn}
                onPress={() => {
                  hapticSelection();
                  setCurrentTab('CATALOG');
                }}
                activeOpacity={0.85}
              >
                <Ionicons name="cart" size={16} color="#FFFFFF" />
                <Text style={styles.goToCatalogBtnText}>Hacer primer pedido</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* SECCIÓN 1: PEDIDOS ACTIVOS EN CAMINO (FOCO Y ALTA PRIORIDAD VISUAL) */}
          {(ordersFilter === 'ALL' || ordersFilter === 'ACTIVE') && activeOrders.length > 0 && (
            <View style={{ marginBottom: SPACING.lg }}>
              <View style={styles.sectionHeaderRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={styles.pulseDot} />
                  <Text style={styles.sectionHeaderTitle}>Despacho en Camino</Text>
                </View>
                <View style={styles.sectionHeaderBadge}>
                  <Text style={styles.sectionHeaderBadgeText}>
                    {activeOrders.length === 1 ? '1 activo' : `${activeOrders.length} activos`}
                  </Text>
                </View>
              </View>

              {/* Selector de Despachos Concurrentes (Multi-Camión) */}
              {activeOrders.length > 1 && (
                <View style={styles.multiDispatchCard}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                    <Ionicons name="layers" size={15} color={COLORS.primary} />
                    <Text style={styles.multiDispatchTitle}>
                      {activeOrders.length} camiones asignados para tu entrega
                    </Text>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                  >
                    {activeOrders.map((ord) => {
                      const isSel = ord.id === activeOrder?.id;
                      const catEmoji =
                        ord.category === 'GAS'
                          ? '🔥'
                          : ord.category === 'WATER'
                          ? '💧'
                          : ord.category === 'BAKERY'
                          ? '🥖'
                          : '🧴';
                      const catLabel =
                        ord.category === 'GAS'
                          ? 'Gas GLP'
                          : ord.category === 'WATER'
                          ? 'Agua'
                          : ord.category === 'BAKERY'
                          ? 'Panadería'
                          : 'Limpieza';

                      return (
                        <TouchableOpacity
                          key={ord.id}
                          style={[styles.multiDispatchTab, isSel && styles.multiDispatchTabActive]}
                          onPress={() => {
                            hapticSelection();
                            setSelectedActiveOrderId(ord.id);
                          }}
                          activeOpacity={0.8}
                        >
                          <Text style={{ fontSize: 16 }}>{catEmoji}</Text>
                          <View>
                            <Text
                              style={[
                                styles.multiDispatchTabText,
                                isSel && styles.multiDispatchTabTextActive,
                              ]}
                            >
                              {catLabel} • {ord.orderCode}
                            </Text>
                            <Text
                              style={[
                                styles.multiDispatchTabSub,
                                isSel && styles.multiDispatchTabSubActive,
                              ]}
                            >
                              {ord.status === 'IN_TRANSIT' ? 'En Ruta 🚚' : 'Preparando 📦'}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              {/* Tarjeta Viva de Seguimiento del Pedido Seleccionado */}
              {activeOrder && (
                <View style={styles.trackerCard}>
                  <View style={styles.trackerHeaderRow}>
                    <View
                      style={[
                        styles.statusBadge,
                        activeOrder.status === 'IN_TRANSIT' && styles.statusBadgeInTransit,
                      ]}
                    >
                      <View
                        style={[
                          styles.pulseDot,
                          activeOrder.status === 'IN_TRANSIT' && styles.pulseDotInTransit,
                        ]}
                      />
                      <Text style={styles.statusBadgeText}>
                        {activeOrder.status === 'IN_TRANSIT'
                          ? 'EN CAMINO A TU DIRECCIÓN'
                          : 'PEDIDO RECIBIDO'}
                      </Text>
                    </View>
                    <Text style={styles.trackerOrderCode}>{activeOrder.orderCode}</Text>
                  </View>

                  {/* Stepper Visual de Progreso */}
                  <View style={styles.stepperContainer}>
                    <View style={styles.stepCol}>
                      <View style={[styles.stepCircle, styles.stepCircleCompleted]}>
                        <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                      </View>
                      <Text style={styles.stepLabelActive}>Recibido</Text>
                    </View>

                    <View
                      style={[
                        styles.stepLine,
                        activeOrder.status === 'IN_TRANSIT' && styles.stepLineActive,
                      ]}
                    />

                    <View style={styles.stepCol}>
                      <View
                        style={[
                          styles.stepCircle,
                          activeOrder.status === 'IN_TRANSIT'
                            ? styles.stepCircleActive
                            : styles.stepCirclePending,
                        ]}
                      >
                        <Ionicons
                          name="bicycle"
                          size={14}
                          color={activeOrder.status === 'IN_TRANSIT' ? '#FFFFFF' : '#94A3B8'}
                        />
                      </View>
                      <Text
                        style={
                          activeOrder.status === 'IN_TRANSIT'
                            ? styles.stepLabelActive
                            : styles.stepLabelMuted
                        }
                      >
                        En Ruta
                      </Text>
                    </View>

                    <View style={styles.stepLine} />

                    <View style={styles.stepCol}>
                      <View style={[styles.stepCircle, styles.stepCirclePending]}>
                        <Ionicons name="storefront" size={14} color="#94A3B8" />
                      </View>
                      <Text style={styles.stepLabelMuted}>Entrega</Text>
                    </View>
                  </View>

                  {/* Ficha del Conductor con Contacto Rápido */}
                  <View style={styles.driverBox}>
                    <View style={styles.driverAvatar}>
                      <Ionicons name="person" size={20} color={COLORS.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.driverNameTitle}>
                        {activeOrder.driverAssigned || 'Carlos Mendoza (Camión 02)'}
                      </Text>
                      <Text style={styles.driverSubText}>Distribuidor oficial asignado</Text>
                    </View>
                    <View style={styles.driverActionsRow}>
                      <TouchableOpacity
                        style={styles.driverActionBtn}
                        onPress={() => handleCallDriver()}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="call" size={16} color="#FFFFFF" />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.driverActionBtn, { backgroundColor: '#16A34A' }]}
                        onPress={handleWhatsAppDriver}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Desglose de Artículos Consolidados */}
                  <View style={styles.orderSummaryCard}>
                    <Text style={styles.orderSummaryTitle}>Artículos del Despacho</Text>
                    {activeOrder.items.map((item, idx) => (
                      <View key={idx} style={styles.summaryItemRow}>
                        <Text style={styles.summaryItemName}>
                          {item.quantity}x {item.name}
                        </Text>
                        <Text style={styles.summaryItemPrice}>
                          {formatCurrency(item.quantity * item.unitPrice)}
                        </Text>
                      </View>
                    ))}
                    <View style={styles.divider} />
                    <View style={styles.totalRowSummary}>
                      <Text style={styles.totalRowSummaryLabel}>Total a Pagar:</Text>
                      <Text style={styles.totalRowSummaryValue}>
                        {formatCurrency(activeOrder.totalAmount)}
                      </Text>
                    </View>
                    <Text style={styles.paymentMethodNotice}>
                      Pago: {activeOrder.paymentMethod === 'CASH' ? 'Efectivo al recibir' : 'Yape / Plin Digital'}
                    </Text>

                    <TouchableOpacity
                      style={[styles.repeatOrderBtn, { marginTop: 10, justifyContent: 'center', paddingVertical: 8 }]}
                      onPress={() => {
                        hapticSelection();
                        navigation.navigate('OrderDetailScreen', { orderId: activeOrder.id });
                      }}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="camera-outline" size={14} color={COLORS.primary} />
                      <Text style={styles.repeatOrderBtnText}>Ver detalle y adjuntar comprobante</Text>
                    </TouchableOpacity>

                    {activeOrder.status === 'PENDING' && (
                      <TouchableOpacity
                        style={{
                          marginTop: 8,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 5,
                          paddingVertical: 8,
                          borderRadius: RADIUS.sm,
                          borderWidth: 1,
                          borderColor: '#FECACA',
                          backgroundColor: '#FEF2F2',
                        }}
                        onPress={() => handleCancelPendingOrder(activeOrder)}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="close-circle-outline" size={14} color="#DC2626" />
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#DC2626' }}>
                          Cancelar pedido
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              )}
            </View>
          )}

          {/* MENSAJE CALMANTE SI FILTRA POR "EN CAMINO" PERO NO TIENE ACTIVOS */}
          {ordersFilter === 'ACTIVE' && activeOrders.length === 0 && pastOrders.length > 0 && (
            <View style={styles.emptyStateCard}>
              <View style={styles.emptyStateIconCircle}>
                <Ionicons name="checkmark-done-circle" size={38} color="#059669" />
              </View>
              <Text style={styles.emptyStateTitle}>¡Todo entregado!</Text>
              <Text style={styles.emptyStateSub}>
                No tienes entregas pendientes en camino en este momento.
              </Text>
              <TouchableOpacity
                style={styles.goToCatalogBtn}
                onPress={() => {
                  hapticSelection();
                  setCurrentTab('CATALOG');
                }}
                activeOpacity={0.85}
              >
                <Ionicons name="cart" size={16} color="#FFFFFF" />
                <Text style={styles.goToCatalogBtnText}>Hacer un Nuevo Pedido</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* BANNER TRANQUILIZADOR EN "TODOS" SI NO HAY ACTIVOS PERO SÍ HISTORIAL */}
          {ordersFilter === 'ALL' && activeOrders.length === 0 && pastOrders.length > 0 && (
            <View style={styles.allDeliveredBanner}>
              <Ionicons name="checkmark-circle" size={18} color="#059669" />
              <Text style={styles.allDeliveredBannerText}>
                No tienes entregas pendientes en camino. Revisa tus pedidos anteriores:
              </Text>
            </View>
          )}

          {/* SECCIÓN 2: HISTORIAL DE PEDIDOS RECIBIDOS (ORDENADOS RECIENTES ARRIBA + REPETIR EN 1 TOQUE) */}
          {(ordersFilter === 'ALL' || ordersFilter === 'HISTORY') && pastOrders.length > 0 && (
            <View>
              <View style={styles.sectionHeaderRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="time-outline" size={16} color={COLORS.textSecondary} />
                  <Text style={styles.sectionHeaderTitle}>Historial de Entregas</Text>
                </View>
                <Text style={{ fontSize: 11, color: COLORS.textMuted }}>
                  {pastOrders.length} {pastOrders.length === 1 ? 'pedido' : 'pedidos'}
                </Text>
              </View>

              <View style={{ gap: 12 }}>
                {pastOrders.map((past) => (
                  <View key={past.id} style={styles.historyCard}>
                    <View style={styles.historyCardTop}>
                      <View>
                        <Text style={styles.historyOrderCode}>{past.orderCode}</Text>
                        <Text style={styles.historyDate}>{formatDateTime(past.createdAt)}</Text>
                      </View>
                      <View style={styles.deliveredPill}>
                        <Ionicons name="checkmark-circle" size={13} color="#059669" />
                        <Text style={styles.deliveredPillText}>Recibido</Text>
                      </View>
                    </View>

                    <Text style={styles.historyItemsSummary} numberOfLines={2}>
                      {past.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                    </Text>

                    <View style={styles.historyCardBottom}>
                      <Text style={styles.historyTotalText}>
                        {formatCurrency(past.totalAmount)}
                      </Text>

                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <TouchableOpacity
                          style={[styles.repeatOrderBtn, { backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' }]}
                          onPress={() => {
                            hapticSelection();
                            navigation.navigate('OrderDetailScreen', { orderId: past.id });
                          }}
                          activeOpacity={0.8}
                        >
                          <Ionicons name="document-text-outline" size={13} color={COLORS.textSecondary} />
                          <Text style={[styles.repeatOrderBtnText, { color: COLORS.textSecondary }]}>Detalle</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.repeatOrderBtn}
                          onPress={() => handleRepeatPastOrder(past)}
                          activeOpacity={0.8}
                        >
                          <Ionicons name="refresh" size={14} color={COLORS.primary} />
                          <Text style={styles.repeatOrderBtnText}>Repetir</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                    {/* Calificación rápida 1-5 estrellas del servicio recibido */}
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginTop: 10,
                        paddingTop: 8,
                        borderTopWidth: 1,
                        borderTopColor: '#F1F5F9',
                      }}
                    >
                      <Text style={{ fontSize: 11.5, fontWeight: '600', color: COLORS.textSecondary }}>
                        {past.rating
                          ? `Tu calificación: ${past.rating}/5`
                          : 'Califica este servicio:'}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 4 }}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <TouchableOpacity
                            key={star}
                            onPress={() => handleRatePastOrder(past, star)}
                            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                          >
                            <Ionicons
                              name={(past.rating || 0) >= star ? 'star' : 'star-outline'}
                              size={18}
                              color={(past.rating || 0) >= star ? '#F59E0B' : '#CBD5E1'}
                            />
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* MENSAJE SI FILTRA POR "RECIBIDOS" PERO NO TIENE HISTORIAL */}
          {ordersFilter === 'HISTORY' && pastOrders.length === 0 && activeOrders.length > 0 && (
            <View style={styles.emptyStateCard}>
              <View style={styles.emptyStateIconCircle}>
                <Ionicons name="time-outline" size={38} color={COLORS.textMuted} />
              </View>
              <Text style={styles.emptyStateTitle}>Sin entregas completadas</Text>
              <Text style={styles.emptyStateSub}>
                Tienes {activeOrders.length} despacho(s) en camino. Aparecerán aquí una vez que los recibas.
              </Text>
            </View>
          )}
        </ScrollView>
      )}

      {/* BARRA FLOTANTE DE CARRITO ACTIVO (APARECE CUANDO HAY ARTÍCULOS) */}
      {totalCartItems > 0 && currentTab === 'CATALOG' && (
        <View style={styles.floatingCartContainer} pointerEvents="box-none">
          <TouchableOpacity
            style={styles.floatingCartBar}
            onPress={handleOpenCartModal}
            activeOpacity={0.88}
          >
            <View style={styles.floatingCartLeft}>
              <View style={styles.floatingCartBadge}>
                <Text style={styles.floatingCartBadgeText}>{totalCartItems}</Text>
              </View>
              <View>
                <Text style={styles.floatingCartTitle}>
                  {totalCartItems === 1 ? '1 producto seleccionado' : `${totalCartItems} productos seleccionados`}
                </Text>
                <Text style={styles.floatingCartAmount}>
                  Total: {formatCurrency(totalCartAmount)}
                </Text>
              </View>
            </View>

            <View style={styles.floatingCartRightBtn}>
              <Text style={styles.floatingCartRightBtnText}>Ver Pedido</Text>
              <Ionicons name="chevron-forward" size={16} color="#FFFFFF" />
            </View>
          </TouchableOpacity>
        </View>
      )}

      {/* Barra de navegación inferior unificada */}
      <FloatingBottomDock
        activeTab={currentTab === 'CATALOG' ? 'PRODUCTS' : 'ORDERS'}
        navigation={navigation}
        onClientTabSelect={(tab) => setCurrentTab(tab)}
        ordersTabTourId="client-orders-tab"
      />

      {/* Modal modular de carrito y confirmación de pedido */}
      <ClientCartModal
        visible={isCartModalVisible}
        user={user}
        totalCartItems={totalCartItems}
        totalCartAmount={totalCartAmount}
        cartGroupedByCategory={cartGroupedByCategory}
        suggestedComplements={suggestedComplements}
        cartPaymentMethod={cartPaymentMethod}
        cartCashGiven={cartCashGiven}
        quickCashDenominations={quickCashDenominations}
        estimatedCartChange={estimatedCartChange}
        cartEvidenceUri={cartEvidenceUri}
        orderNotes={orderNotes}
        onClose={handleCloseCartModalWithoutOrder}
        onUpdateQuantity={handleUpdateCartQuantity}
        onAddComplement={handleAddToCart}
        onOpenMapPicker={() => {
          setIsCartModalVisible(false);
          setIsMapModalVisible(true);
        }}
        onChangePaymentMethod={setCartPaymentMethod}
        onChangeCashGiven={setCartCashGiven}
        onChangeEvidenceUri={setCartEvidenceUri}
        onChangeOrderNotes={setOrderNotes}
        onConfirmOrder={handleConfirmCartOrder}
      />

      {/* Modal para fijar ubicación GPS en el mapa */}
      <LocationPickerModal
        visible={isMapModalVisible}
        onClose={() => setIsMapModalVisible(false)}
        onSelectLocation={handleSelectGpsLocation}
        initialLatitude={user?.latitude || -18.0139}
        initialLongitude={user?.longitude || -70.2519}
        title="Fijar tu PIN de Entrega"
        subtitle="Mueve el mapa para que el distribuidor llegue a tu puerta exacta"
        addressHint={user?.deliveryAddress || 'Tacna Centro'}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerInfoCol: {
    flex: 1,
    marginRight: 10,
  },
  welcomeGreeting: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  addressClickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  addressLine: {
    fontSize: 12,
    color: COLORS.textSecondary,
    maxWidth: 160,
  },
  gpsPillTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginLeft: 4,
  },
  gpsPillTagText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primary,
  },
  headerProfileBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#ECFDF5',
    borderWidth: 1.5,
    borderColor: '#6EE7B7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatarEmoji: {
    fontSize: 20,
  },
  headerProfileText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  scrollContent: {
    padding: SPACING.md,
    paddingBottom: 130, // Amplio espacio para que el contenido no quede oculto detrás del navbar flotante
  },
  /* Banner Compacto de Pedido Activo en Catálogo */
  activeOrderBannerCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    gap: 10,
  },
  activeOrderBannerCompactTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primary,
  },
  activeOrderBannerCompactSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  /* Selector de rubros */
  bentoHubContainer: {
    marginBottom: SPACING.md,
  },
  bentoHubHeader: {
    marginBottom: 10,
  },
  bentoHubTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  bentoHubSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  bentoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  bentoCard: {
    width: (width - 44 - 10) / 2,
    borderRadius: RADIUS.lg,
    padding: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    elevation: 2,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  bentoCardWater: {
    backgroundColor: '#F0F9FF',
    borderColor: '#BAE6FD',
  },
  bentoCardWaterActive: {
    borderColor: '#0284C7',
    borderWidth: 2,
    backgroundColor: '#E0F2FE',
  },
  bentoCardGas: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FED7AA',
  },
  bentoCardGasActive: {
    borderColor: '#EA580C',
    borderWidth: 2,
    backgroundColor: '#FFEDD5',
  },
  bentoCardBakery: {
    backgroundColor: '#FEFCE8',
    borderColor: '#FEF08A',
  },
  bentoCardBakeryActive: {
    borderColor: '#CA8A04',
    borderWidth: 2,
    backgroundColor: '#FEF9C3',
  },
  bentoCardCleaning: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  bentoCardCleaningActive: {
    borderColor: '#16A34A',
    borderWidth: 2,
    backgroundColor: '#DCFCE7',
  },
  bentoCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  bentoEmoji: {
    fontSize: 24,
  },
  bentoCartCountBadge: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  bentoCartCountText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  bentoEtaBadge: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  bentoEtaText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#0369A1',
  },
  bentoCardName: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  bentoCardDesc: {
    fontSize: 10,
    color: COLORS.textSecondary,
    marginTop: 1,
    marginBottom: 8,
  },
  bentoTruckTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    alignSelf: 'flex-start',
  },
  bentoTruckTagText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#0369A1',
  },
  bentoResetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    marginTop: 10,
  },
  bentoResetPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  /* Multi-Vehículo Cart */
  multiVehicleCartBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  multiVehicleCartBannerText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
    flex: 1,
    lineHeight: 15,
  },
  cartCategoryGroupCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.md,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cartCategoryGroupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  cartCategoryGroupTruck: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  cartCategoryGroupSubtotal: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primary,
  },
  returnableNoticePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    marginTop: 6,
  },
  returnableNoticePillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#92400E',
    flex: 1,
  },
  /* Cuadrícula de productos */
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  gridCard: {
    width: CARD_WIDTH,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    justifyContent: 'space-between',
  },
  cardEmojiHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  unitPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  unitPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  gridProductName: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
    minHeight: 38,
  },
  gridBottomRow: {
    marginTop: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  gridPriceText: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.primary,
  },
  gridAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    gap: 2,
  },
  gridAddBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  gridStepperGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  gridStepperBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  gridStepperValue: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primary,
    minWidth: 16,
    textAlign: 'center',
  },
  /* Multi-Despacho Simultáneo */
  multiDispatchCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.sm + 2,
    marginBottom: SPACING.md,
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    elevation: 2,
  },
  multiDispatchTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
  },
  multiDispatchTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  multiDispatchTabActive: {
    backgroundColor: '#EFF6FF',
    borderColor: COLORS.primary,
  },
  multiDispatchTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  multiDispatchTabTextActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
  multiDispatchTabSub: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  multiDispatchTabSubActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  /* Rastreador */
  trackerCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    elevation: 3,
  },
  trackerHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    gap: 6,
  },
  statusBadgeInTransit: {
    backgroundColor: '#EFF6FF',
  },
  pulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#D97706',
  },
  pulseDotInTransit: {
    backgroundColor: COLORS.primary,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#92400E',
    letterSpacing: 0.5,
  },
  trackerOrderCode: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textSecondary,
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: SPACING.md,
  },
  stepCol: {
    alignItems: 'center',
  },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCircleCompleted: {
    backgroundColor: COLORS.success,
  },
  stepCircleActive: {
    backgroundColor: COLORS.primary,
  },
  stepCirclePending: {
    backgroundColor: '#E2E8F0',
  },
  stepLabelActive: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 4,
  },
  stepLabelMuted: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.textMuted,
    marginTop: 4,
  },
  stepLine: {
    flex: 1,
    height: 3,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 8,
    marginTop: -14,
  },
  stepLineActive: {
    backgroundColor: COLORS.primary,
  },
  driverBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginVertical: SPACING.sm,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  driverAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  driverNameTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  driverSubText: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  driverActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  driverActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderSummaryCard: {
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  orderSummaryTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  summaryItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  summaryItemName: {
    fontSize: 12,
    color: COLORS.textSecondary,
    flex: 1,
  },
  summaryItemPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 6,
  },
  totalRowSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalRowSummaryLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  totalRowSummaryValue: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.primary,
  },
  paymentMethodNotice: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  emptyStateCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyStateIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  emptyStateTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  emptyStateSub: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: SPACING.lg,
  },
  goToCatalogBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    height: 42,
    borderRadius: RADIUS.md,
    gap: 8,
  },
  goToCatalogBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  /* Historial */
  historyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  historyCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  historyOrderCode: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  historyDate: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  deliveredPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  deliveredPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#059669',
  },
  historyItemsSummary: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  historyCardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F8FAFC',
    paddingTop: 8,
  },
  historyTotalText: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.textPrimary,
  },
  repeatOrderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  repeatOrderBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  /* Filtros de pedidos */
  ordersFilterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: SPACING.md,
  },
  ordersFilterPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: RADIUS.md,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 5,
  },
  ordersFilterPillActive: {
    backgroundColor: '#EFF6FF',
    borderColor: COLORS.primary,
  },
  ordersFilterPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  ordersFilterPillTextActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
  ordersFilterCountBadge: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 10,
  },
  ordersFilterCountBadgeActive: {
    backgroundColor: COLORS.primary,
  },
  ordersFilterCountText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#475569',
  },
  ordersFilterCountTextActive: {
    color: '#FFFFFF',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    marginTop: 4,
  },
  sectionHeaderTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  sectionHeaderBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  sectionHeaderBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primary,
  },
  allDeliveredBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: SPACING.md,
  },
  allDeliveredBannerText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#166534',
    flex: 1,
  },
  /* Barra Flotante de Carrito Activo */
  floatingCartContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: Platform.OS === 'ios' ? 84 : 74,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    zIndex: 9998,
  },
  floatingCartBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 390,
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.lg,
    paddingVertical: 10,
    paddingHorizontal: 14,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 8,
  },
  floatingCartLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  floatingCartBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingCartBadgeText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.primary,
  },
  floatingCartTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#E0E7FF',
  },
  floatingCartAmount: {
    fontSize: 14,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  floatingCartRightBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    gap: 4,
  },
  floatingCartRightBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  /* Floating Dock */
  dockOuterContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingBottom: Platform.OS === 'ios' ? 14 : 4,
    paddingTop: 4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    zIndex: 9999,
  },
  dockBackdropBlur: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: Platform.OS === 'ios' ? 76 : 60,
    backgroundColor: 'rgba(248, 250, 252, 0.94)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(226, 232, 240, 0.7)',
  },
  dockCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    width: '100%',
    maxWidth: 360,
    height: 52,
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 6,
  },
  dockItem: {
    flex: 1,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    paddingHorizontal: 2,
  },
  dockItemActive: {
    backgroundColor: '#EFF6FF',
  },
  dockIconWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    width: 24,
    height: 20,
  },
  dockLabel: {
    fontSize: 9,
    marginTop: 1,
  },
  dockLabelActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
  dockLabelInactive: {
    color: '#64748B',
    fontWeight: '600',
  },
  dockBadgeRed: {
    position: 'absolute',
    top: -5,
    right: -8,
    backgroundColor: COLORS.danger,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  dockBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
  },
  /* Modal Carrito */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  cartModalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    width: '100%',
    maxWidth: 380,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  modalSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  cartItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.md,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cartItemName: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  cartItemUnit: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  cartItemStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    marginHorizontal: 8,
  },
  cartStepperBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  cartStepperValue: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textPrimary,
    minWidth: 18,
    textAlign: 'center',
  },
  cartItemSubtotal: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.primary,
    minWidth: 54,
    textAlign: 'right',
  },
  cartAddressCard: {
    backgroundColor: '#F0FDF4',
    borderRadius: RADIUS.md,
    padding: 10,
    marginVertical: 10,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  cartAddressTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#166534',
  },
  cartChangeGpsLink: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  cartAddressText: {
    fontSize: 12,
    color: '#14532D',
    marginTop: 2,
    fontWeight: '600',
  },
  cartAddressRef: {
    fontSize: 11,
    color: '#15803D',
    marginTop: 1,
  },
  missingGpsPillAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    marginTop: 8,
  },
  missingGpsPillAlertText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#DC2626',
    flex: 1,
  },
  paymentSection: {
    marginVertical: 6,
  },
  paymentLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  paymentOptionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  paymentOptionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  paymentOptionActive: {
    backgroundColor: '#EFF6FF',
    borderColor: COLORS.primary,
  },
  paymentOptionText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  paymentOptionTextActive: {
    color: COLORS.primary,
  },
  paymentSubLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    marginBottom: 6,
  },
  cashQuickChipsRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  cashQuickChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cashQuickChipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: COLORS.primary,
  },
  cashQuickChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  cashQuickChipTextActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
  notesInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  totalRowLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  totalRowValue: {
    fontSize: 18,
    fontWeight: '900',
    color: COLORS.primary,
  },
  confirmOrderFinalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    height: TOUCH_TARGET.buttonHeight,
    marginTop: SPACING.md,
    gap: 8,
  },
  confirmOrderFinalBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
