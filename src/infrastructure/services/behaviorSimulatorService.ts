import {
  AnalyticsEvent,
  BehavioralAnalyticsReport,
  CategoryMetric,
  CustomerPersonaType,
  CustomerSegmentMetric,
  FunnelStepMetric,
  HourlyMetric,
  MissedSearchMetric,
  PaymentConversionMetric,
  SimulatedClientProfile,
  SimulationDataset,
  StrategicRecommendation,
  TopProductMetric,
  WeekdayMetric,
} from '../../domain/models/Analytics';
import { Order, PaymentMethod, ProductCategory } from '../../domain/models/Order';
import { INITIAL_PRODUCTS, Product } from '../../domain/models/Product';
import { Customer } from '../../domain/models/Customer';

const TACNA_DISTRICTS = [
  { name: 'Tacna (Cercado)', weight: 30 },
  { name: 'Gregorio Albarracín', weight: 28 },
  { name: 'Alto de la Alianza', weight: 15 },
  { name: 'Ciudad Nueva', weight: 12 },
  { name: 'Pocollay', weight: 10 },
  { name: 'Calana', weight: 3 },
  { name: 'Pachía', weight: 2 },
];

const FIRST_NAMES = [
  'María', 'Carlos', 'Lucía', 'Jorge', 'Rosa', 'Luis', 'Ana', 'Pedro',
  'Carmen', 'Miguel', 'Sofía', 'Diego', 'Valeria', 'José', 'Patricia', 'Andrés',
  'Claudia', 'Fernando', 'Elena', 'Raúl', 'Gabriela', 'Ricardo', 'Milagros', 'Hugo',
];

const LAST_NAMES = [
  'Quispe', 'Mamani', 'Flores', 'Choque', 'Condori', 'Vargas', 'Paredes', 'Rojas',
  'Ticona', 'Salazar', 'Castillo', 'Mendoza', 'Sánchez', 'Torres', 'Herrera', 'Gutiérrez',
];

const B2B_NAMES = [
  'Bodega Don Pepe', 'Restaurante El Sabor Tacneño', 'Panadería Santa Rosa',
  'Pollería La Brasa Sur', 'Minimarket San Martín', 'Cafetería Central',
  'Cevichería Mar Azul', 'Hospedaje Los Olivos', 'Botica Salud Viva',
  'Juguería Mercado Grau', 'Pizzería Napoli', 'Lavandería Express',
];

const MISSED_SEARCH_CANDIDATES: Array<{ query: string; category: string; weight: number }> = [
  { query: 'Pack 12 botellas agua 625ml', category: 'Agua', weight: 26 },
  { query: 'Dispensador manual para bidón', category: 'Agua', weight: 22 },
  { query: 'Válvula reguladora de gas', category: 'Gas GLP', weight: 18 },
  { query: 'Pan integral embolsado', category: 'Panadería', weight: 14 },
  { query: 'Alcohol en gel 1L', category: 'Limpieza', weight: 11 },
  { query: 'Hielo en cubos bolsa 3kg', category: 'Agua', weight: 9 },
];

const ABANDON_REASONS = [
  { reason: 'Fricción al subir comprobante Yape/Plin', weight: 38 },
  { reason: 'Dirección sin PIN confirmado en mapa', weight: 24 },
  { reason: 'Monto mayor al esperado o sin vuelto', weight: 19 },
  { reason: 'Cierre rápido sin completar datos', weight: 19 },
];

const EXIT_SCREENS_BOUNCE = [
  { screen: 'Catálogo (sin agregar)', weight: 46 },
  { screen: 'Buscador sin resultados', weight: 27 },
  { screen: 'Resumen de Carrito', weight: 18 },
  { screen: 'Inicio / Registro', weight: 9 },
];

const CATEGORY_LABELS: Record<string, string> = {
  WATER: 'Agua Purificada',
  GAS: 'Gas GLP',
  BAKERY: 'Panadería',
  CLEANING: 'Limpieza',
};

const PAYMENT_LABELS: Record<string, string> = {
  CASH: 'Efectivo',
  YAPE_PLIN: 'Yape / Plin',
  TRANSFER: 'Transferencia',
  CARD: 'Tarjeta',
};

const PERSONA_META: Record<
  CustomerPersonaType,
  { label: string; description: string; color: string }
> = {
  FREQUENT_HOME: {
    label: 'Hogares frecuentes',
    description: 'Reponen agua y gas cada semana con alta lealtad.',
    color: '#059669',
  },
  B2B_VOLUME: {
    label: 'Negocios y bodegas',
    description: 'Pocas cuentas pero pedidos grandes y ticket muy alto.',
    color: '#2563EB',
  },
  IMPULSE_FAST: {
    label: 'Compradores rápidos',
    description: 'Entran, repiten pedido o compran en menos de 1 minuto.',
    color: '#0891B2',
  },
  CHECKOUT_DROPPER: {
    label: 'Abandonan en el pago',
    description: 'Arman carrito pero frenan al confirmar pago o dirección.',
    color: '#D97706',
  },
  WINDOW_SHOPPER: {
    label: 'Solo exploran (rebote)',
    description: 'Abren la app menos de 25 s sin agregar productos.',
    color: '#64748B',
  },
  AT_RISK: {
    label: 'Inactivos / En riesgo',
    description: 'Compraron antes pero llevan más de 14 días sin volver.',
    color: '#DC2626',
  },
};

const WEEKDAY_LABELS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

// Generador pseudoaleatorio reproducible con entropía por ejecución
const createRng = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

const pickWeighted = <T extends { weight: number }>(items: T[], rand: () => number): T => {
  const total = items.reduce((sum, i) => sum + i.weight, 0);
  let r = rand() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return items[items.length - 1];
};

// Distribución horaria realista para reparto en Tacna (picos mañana 8-11h y tarde/noche 18-20h; valle 14-16h)
const HOURLY_WEIGHTS: Array<{ hour: number; weight: number }> = [
  { hour: 6, weight: 2 },
  { hour: 7, weight: 5 },
  { hour: 8, weight: 11 },
  { hour: 9, weight: 14 },
  { hour: 10, weight: 13 },
  { hour: 11, weight: 10 },
  { hour: 12, weight: 7 },
  { hour: 13, weight: 5 },
  { hour: 14, weight: 2.5 },
  { hour: 15, weight: 2 },
  { hour: 16, weight: 3 },
  { hour: 17, weight: 6 },
  { hour: 18, weight: 11 },
  { hour: 19, weight: 13 },
  { hour: 20, weight: 10 },
  { hour: 21, weight: 6 },
  { hour: 22, weight: 2.5 },
  { hour: 23, weight: 1 },
];

const formatHourLabel = (h: number): string => `${String(h).padStart(2, '0')}h`;

/**
 * Genera una simulación aislada de 100 clientes ficticios durante 30 días
 * ejercitando todo el embudo (visitas, búsquedas, carritos, abandonos, compras y recurrencia).
 */
export const generate100ClientSimulation = (
  liveProducts: Product[],
  seed: number = Date.now()
): SimulationDataset => {
  const rand = createRng(seed);
  const catalog = liveProducts.length > 0 ? liveProducts : INITIAL_PRODUCTS;
  const now = Date.now();
  const daysWindow = 30;

  const waterProducts = catalog.filter((p) => p.category === 'WATER');
  const gasProducts = catalog.filter((p) => p.category === 'GAS');
  const bakeryProducts = catalog.filter((p) => p.category === 'BAKERY');
  const cleaningProducts = catalog.filter((p) => p.category === 'CLEANING');

  const pickProductByPersona = (persona: CustomerPersonaType): Product => {
    if (persona === 'B2B_VOLUME') {
      const heavy = catalog.filter(
        (p) =>
          p.price >= 50 ||
          p.category === 'BAKERY' ||
          p.category === 'CLEANING' ||
          p.name.toLowerCase().includes('45kg')
      );
      if (heavy.length > 0) {
        return heavy[Math.floor(rand() * heavy.length)];
      }
    }
    const r = rand();
    if (r < 0.44 && waterProducts.length > 0) {
      return waterProducts[Math.floor(rand() * waterProducts.length)];
    }
    if (r < 0.74 && gasProducts.length > 0) {
      return gasProducts[Math.floor(rand() * gasProducts.length)];
    }
    if (r < 0.87 && cleaningProducts.length > 0) {
      return cleaningProducts[Math.floor(rand() * cleaningProducts.length)];
    }
    if (bakeryProducts.length > 0) {
      return bakeryProducts[Math.floor(rand() * bakeryProducts.length)];
    }
    return catalog[Math.floor(rand() * catalog.length)];
  };

  // Distribución realista de los 100 clientes en 6 perfiles humanos
  const personaPlan: CustomerPersonaType[] = [
    ...Array<CustomerPersonaType>(26).fill('FREQUENT_HOME'),
    ...Array<CustomerPersonaType>(12).fill('B2B_VOLUME'),
    ...Array<CustomerPersonaType>(14).fill('IMPULSE_FAST'),
    ...Array<CustomerPersonaType>(20).fill('CHECKOUT_DROPPER'),
    ...Array<CustomerPersonaType>(16).fill('WINDOW_SHOPPER'),
    ...Array<CustomerPersonaType>(12).fill('AT_RISK'),
  ];

  const clients: SimulatedClientProfile[] = [];
  const events: AnalyticsEvent[] = [];
  const comboMap = new Map<string, { count: number; totalTicket: number }>();

  let eventCounter = 1;
  const nextEvId = () => `sim-ev-${eventCounter++}`;

  const makeTimestamp = (daysAgo: number, hour: number): string => {
    const d = new Date(now - daysAgo * 86400 * 1000);
    d.setHours(hour, Math.floor(rand() * 58), Math.floor(rand() * 58), 0);
    return d.toISOString();
  };

  personaPlan.forEach((persona, idx) => {
    const clientId = `sim-client-${String(idx + 1).padStart(3, '0')}`;
    const district = pickWeighted(TACNA_DISTRICTS, rand).name;
    const isB2B = persona === 'B2B_VOLUME';
    const name = isB2B
      ? B2B_NAMES[idx % B2B_NAMES.length]
      : `${FIRST_NAMES[Math.floor(rand() * FIRST_NAMES.length)]} ${
          LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)]
        }`;

    const preferredPayment: PaymentMethod = isB2B
      ? rand() < 0.55
        ? 'TRANSFER'
        : 'CASH'
      : rand() < 0.52
      ? 'YAPE_PLIN'
      : 'CASH';

    // Cantidad de sesiones en 30 días según perfil
    const sessionsCount =
      persona === 'FREQUENT_HOME'
        ? 5 + Math.floor(rand() * 5)
        : persona === 'B2B_VOLUME'
        ? 4 + Math.floor(rand() * 4)
        : persona === 'IMPULSE_FAST'
        ? 3 + Math.floor(rand() * 4)
        : persona === 'CHECKOUT_DROPPER'
        ? 3 + Math.floor(rand() * 4)
        : persona === 'AT_RISK'
        ? 2 + Math.floor(rand() * 2)
        : 2 + Math.floor(rand() * 3);

    let ordersCount = 0;
    let abandonedCount = 0;
    let totalSpent = 0;
    let totalDuration = 0;
    let minDaysSinceOrder: number | null = null;
    const productTally = new Map<string, { count: number; category: ProductCategory }>();

    for (let s = 0; s < sessionsCount; s++) {
      const sessionId = `sim-sess-${idx + 1}-${s + 1}`;
      // Los clientes "en riesgo" solo tuvieron actividad hace 16..29 días
      const daysAgo =
        persona === 'AT_RISK'
          ? 16 + Math.floor(rand() * 13)
          : Math.floor(rand() * daysWindow);
      const hour = pickWeighted(HOURLY_WEIGHTS, rand).hour;
      const ts = makeTimestamp(daysAgo, hour);

      events.push({
        id: nextEvId(),
        sessionId,
        userId: clientId,
        eventType: 'app_open',
        screen: 'Catálogo',
        district,
        createdAt: ts,
      });

      // Comportamiento de explorador / rebote rápido
      if (persona === 'WINDOW_SHOPPER') {
        const quickDur = 7 + Math.floor(rand() * 17); // 7..23 segundos
        totalDuration += quickDur;

        // Muchos buscan productos que no están en el catálogo
        if (rand() < 0.62) {
          const missed = pickWeighted(MISSED_SEARCH_CANDIDATES, rand);
          events.push({
            id: nextEvId(),
            sessionId,
            userId: clientId,
            eventType: 'product_search',
            screen: 'Catálogo',
            searchQuery: missed.query,
            zeroResults: true,
            district,
            createdAt: ts,
          });
        } else {
          const prod = pickProductByPersona(persona);
          events.push({
            id: nextEvId(),
            sessionId,
            userId: clientId,
            eventType: 'category_tap',
            screen: 'Catálogo',
            category: prod.category,
            district,
            createdAt: ts,
          });
        }

        const exitScreen = pickWeighted(EXIT_SCREENS_BOUNCE, rand).screen;
        events.push({
          id: nextEvId(),
          sessionId,
          userId: clientId,
          eventType: 'session_end',
          screen: exitScreen,
          durationSec: quickDur,
          district,
          createdAt: ts,
        });
        continue;
      }

      // El resto navega el catálogo y suele elegir 1 o 2 productos
      const primaryProduct = pickProductByPersona(persona);
      const qtyPrimary =
        persona === 'B2B_VOLUME'
          ? 2 + Math.floor(rand() * 4)
          : primaryProduct.category === 'WATER'
          ? 1 + Math.floor(rand() * 2)
          : 1;

      events.push({
        id: nextEvId(),
        sessionId,
        userId: clientId,
        eventType: 'category_tap',
        screen: 'Catálogo',
        category: primaryProduct.category,
        district,
        createdAt: ts,
      });

      // Búsqueda ocasional sin resultados incluso entre clientes activos
      if (rand() < 0.14) {
        const missed = pickWeighted(MISSED_SEARCH_CANDIDATES, rand);
        events.push({
          id: nextEvId(),
          sessionId,
          userId: clientId,
          eventType: 'product_search',
          screen: 'Catálogo',
          searchQuery: missed.query,
          zeroResults: true,
          district,
          createdAt: ts,
        });
      }

      // Algunos abandonan antes de agregar al carrito (~15%)
      if (rand() < 0.14 && persona !== 'B2B_VOLUME') {
        const dur = 14 + Math.floor(rand() * 22);
        totalDuration += dur;
        events.push({
          id: nextEvId(),
          sessionId,
          userId: clientId,
          eventType: 'session_end',
          screen: 'Catálogo (sin agregar)',
          durationSec: dur,
          district,
          createdAt: ts,
        });
        continue;
      }

      // Agrega producto principal (y a veces un segundo producto para combo)
      let cartTotal = primaryProduct.price * qtyPrimary;
      let secondProduct: Product | null = null;

      events.push({
        id: nextEvId(),
        sessionId,
        userId: clientId,
        eventType: 'add_to_cart',
        screen: 'Catálogo',
        category: primaryProduct.category,
        productName: primaryProduct.name,
        amount: primaryProduct.price * qtyPrimary,
        district,
        createdAt: ts,
      });

      if (catalog.length > 1 && rand() < (persona === 'B2B_VOLUME' ? 0.58 : 0.34)) {
        const others = catalog.filter((p) => p.id !== primaryProduct.id);
        secondProduct = others[Math.floor(rand() * others.length)];
        const qty2 = persona === 'B2B_VOLUME' ? 1 + Math.floor(rand() * 2) : 1;
        cartTotal += secondProduct.price * qty2;
        events.push({
          id: nextEvId(),
          sessionId,
          userId: clientId,
          eventType: 'add_to_cart',
          screen: 'Catálogo',
          category: secondProduct.category,
          productName: secondProduct.name,
          amount: secondProduct.price * qty2,
          district,
          createdAt: ts,
        });
      }

      // Abre modal de checkout
      const paymentUsed: PaymentMethod =
        persona === 'CHECKOUT_DROPPER' && rand() < 0.65 ? 'YAPE_PLIN' : preferredPayment;

      events.push({
        id: nextEvId(),
        sessionId,
        userId: clientId,
        eventType: 'checkout_opened',
        screen: 'Resumen de Carrito',
        category: primaryProduct.category,
        amount: cartTotal,
        paymentMethod: paymentUsed,
        district,
        createdAt: ts,
      });

      // Probabilidad de abandonar la compra en el resumen según perfil
      const abandonProb =
        persona === 'CHECKOUT_DROPPER'
          ? 0.78
          : persona === 'FREQUENT_HOME'
          ? 0.12
          : persona === 'B2B_VOLUME'
          ? 0.1
          : persona === 'IMPULSE_FAST'
          ? 0.18
          : 0.35;

      if (rand() < abandonProb) {
        abandonedCount += 1;
        const reasonObj =
          paymentUsed === 'YAPE_PLIN' && rand() < 0.55
            ? ABANDON_REASONS[0]
            : pickWeighted(ABANDON_REASONS, rand);
        const dur = 28 + Math.floor(rand() * 48);
        totalDuration += dur;

        events.push({
          id: nextEvId(),
          sessionId,
          userId: clientId,
          eventType: 'checkout_abandoned',
          screen: 'Resumen de Carrito',
          category: primaryProduct.category,
          productName: primaryProduct.name,
          amount: cartTotal,
          paymentMethod: paymentUsed,
          reason: reasonObj.reason,
          durationSec: dur,
          district,
          createdAt: ts,
        });

        events.push({
          id: nextEvId(),
          sessionId,
          userId: clientId,
          eventType: 'session_end',
          screen: 'Resumen de Carrito',
          durationSec: dur,
          district,
          createdAt: ts,
        });
        continue;
      }

      // Compra concretada
      ordersCount += 1;
      totalSpent += cartTotal;
      if (minDaysSinceOrder === null || daysAgo < minDaysSinceOrder) {
        minDaysSinceOrder = daysAgo;
      }

      const buyDur =
        persona === 'IMPULSE_FAST'
          ? 34 + Math.floor(rand() * 32)
          : 55 + Math.floor(rand() * 85);
      totalDuration += buyDur;

      // Registrar ventas por producto para ranking real
      const prev1 = productTally.get(primaryProduct.name);
      productTally.set(primaryProduct.name, {
        count: (prev1?.count || 0) + qtyPrimary,
        category: primaryProduct.category,
      });

      events.push({
        id: nextEvId(),
        sessionId,
        userId: clientId,
        eventType: 'order_completed',
        screen: 'Resumen de Carrito',
        category: primaryProduct.category,
        productName: primaryProduct.name,
        amount: cartTotal,
        durationSec: buyDur,
        paymentMethod: paymentUsed,
        district,
        createdAt: ts,
      });

      if (secondProduct) {
        const pairNames = [primaryProduct.name, secondProduct.name].sort();
        const pairKey = `${pairNames[0]} + ${pairNames[1]}`;
        const existingPair = comboMap.get(pairKey) || { count: 0, totalTicket: 0 };
        comboMap.set(pairKey, {
          count: existingPair.count + 1,
          totalTicket: existingPair.totalTicket + cartTotal,
        });
      }

      // Cancelación esporádica (~4%)
      if (rand() < 0.04) {
        events.push({
          id: nextEvId(),
          sessionId,
          userId: clientId,
          eventType: 'order_cancelled',
          screen: 'Mis Pedidos',
          category: primaryProduct.category,
          amount: cartTotal,
          district,
          createdAt: ts,
        });
      }

      events.push({
        id: nextEvId(),
        sessionId,
        userId: clientId,
        eventType: 'session_end',
        screen: 'Mis Pedidos',
        durationSec: buyDur,
        district,
        createdAt: ts,
      });
    }

    let favProduct = catalog[0].name;
    let favCategory: ProductCategory = catalog[0].category;
    let maxQty = -1;
    productTally.forEach((v, k) => {
      if (v.count > maxQty) {
        maxQty = v.count;
        favProduct = k;
        favCategory = v.category;
      }
    });

    clients.push({
      id: clientId,
      name,
      district,
      persona,
      sessionsCount,
      ordersCount,
      abandonedCount,
      totalSpent,
      avgSessionSec: Math.round(totalDuration / Math.max(1, sessionsCount)),
      favoriteCategory: favCategory,
      favoriteProduct: favProduct,
      daysSinceLastOrder: minDaysSinceOrder,
      preferredPayment,
    });
  });

  const comboPairs = Array.from(comboMap.entries())
    .map(([pair, data]) => ({
      pair,
      count: data.count,
      avgTicket: data.totalTicket / Math.max(1, data.count),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  return {
    generatedAt: new Date().toISOString(),
    daysWindow,
    clients,
    events,
    comboPairs,
  };
};

/**
 * Construye el reporte ejecutivo y consejos dinámicos tanto para la simulación de 100 clientes
 * como para la telemetría real capturada en el dispositivo + pedidos reales.
 */
export const computeBehavioralReport = (params: {
  mode: 'REAL' | 'SIMULATED';
  simulation?: SimulationDataset | null;
  realEvents?: AnalyticsEvent[];
  realOrders?: Order[];
  realCustomers?: Customer[];
}): BehavioralAnalyticsReport => {
  const { mode, simulation, realEvents = [], realOrders = [], realCustomers = [] } = params;

  const events: AnalyticsEvent[] =
    mode === 'SIMULATED' && simulation ? simulation.events : realEvents;

  // Sesiones y embudo
  const openSessions = new Set<string>();
  const browseSessions = new Set<string>();
  const cartSessions = new Set<string>();
  const checkoutSessions = new Set<string>();
  const completedSessions = new Set<string>();

  const hourlyMap = new Map<number, HourlyMetric>();
  for (let h = 6; h <= 23; h++) {
    hourlyMap.set(h, {
      hour: h,
      label: formatHourLabel(h),
      sessions: 0,
      orders: 0,
      revenue: 0,
      abandoned: 0,
    });
  }

  const weekdayMap = new Map<number, WeekdayMetric>();
  for (let d = 0; d < 7; d++) {
    weekdayMap.set(d, {
      dayIndex: d,
      label: WEEKDAY_LABELS[d],
      orders: 0,
      revenue: 0,
      abandoned: 0,
    });
  }

  const productMap = new Map<
    string,
    { category: string; units: number; revenue: number; buyers: Set<string> }
  >();
  const categoryMap = new Map<string, { orders: number; revenue: number }>();
  const missedSearchMap = new Map<string, number>();
  const abandonReasonMap = new Map<string, number>();
  const exitScreenMap = new Map<string, number>();
  const districtMap = new Map<string, { orders: number; revenue: number }>();
  const paymentMap = new Map<string, { completed: number; abandoned: number }>();

  let completedOrders = 0;
  let cancelledOrders = 0;
  let totalRevenue = 0;
  let abandonedCheckouts = 0;
  let lostRevenueEstimate = 0;
  let quickExitsUnder20s = 0;
  let totalEndSessions = 0;
  let buyDurationSum = 0;
  let buyDurationCount = 0;
  let bounceDurationSum = 0;
  let bounceDurationCount = 0;

  // En modo REAL, incluir también pedidos reales ya existentes para que nunca salga vacío si aún hay pocos eventos
  const seenOrderIds = new Set<string>();

  events.forEach((ev) => {
    const dt = new Date(ev.createdAt);
    const hr = Math.min(23, Math.max(6, dt.getHours()));
    const wd = dt.getDay();
    const hourBucket = hourlyMap.get(hr)!;
    const wdBucket = weekdayMap.get(wd)!;

    switch (ev.eventType) {
      case 'app_open':
        openSessions.add(ev.sessionId);
        hourBucket.sessions += 1;
        break;
      case 'category_tap':
      case 'product_search':
      case 'screen_view':
        openSessions.add(ev.sessionId);
        browseSessions.add(ev.sessionId);
        if (ev.eventType === 'product_search' && ev.zeroResults && ev.searchQuery) {
          const clean = ev.searchQuery.trim();
          if (clean.length >= 2) {
            missedSearchMap.set(clean, (missedSearchMap.get(clean) || 0) + 1);
          }
        }
        break;
      case 'add_to_cart':
        openSessions.add(ev.sessionId);
        browseSessions.add(ev.sessionId);
        cartSessions.add(ev.sessionId);
        break;
      case 'checkout_opened':
        openSessions.add(ev.sessionId);
        browseSessions.add(ev.sessionId);
        cartSessions.add(ev.sessionId);
        checkoutSessions.add(ev.sessionId);
        break;
      case 'checkout_abandoned': {
        abandonedCheckouts += 1;
        lostRevenueEstimate += ev.amount || 0;
        hourBucket.abandoned += 1;
        wdBucket.abandoned += 1;
        const reason = ev.reason || 'Cierre sin confirmar pago';
        abandonReasonMap.set(reason, (abandonReasonMap.get(reason) || 0) + 1);
        const pm = ev.paymentMethod || 'CASH';
        const pmEntry = paymentMap.get(pm) || { completed: 0, abandoned: 0 };
        pmEntry.abandoned += 1;
        paymentMap.set(pm, pmEntry);
        break;
      }
      case 'order_completed': {
        openSessions.add(ev.sessionId);
        browseSessions.add(ev.sessionId);
        cartSessions.add(ev.sessionId);
        checkoutSessions.add(ev.sessionId);
        completedSessions.add(ev.sessionId);
        completedOrders += 1;
        const amt = ev.amount || 0;
        totalRevenue += amt;
        hourBucket.orders += 1;
        hourBucket.revenue += amt;
        wdBucket.orders += 1;
        wdBucket.revenue += amt;

        if (ev.durationSec) {
          buyDurationSum += ev.durationSec;
          buyDurationCount += 1;
        }

        const cat = ev.category || 'WATER';
        const catEntry = categoryMap.get(cat) || { orders: 0, revenue: 0 };
        catEntry.orders += 1;
        catEntry.revenue += amt;
        categoryMap.set(cat, catEntry);

        if (ev.productName) {
          const pEntry = productMap.get(ev.productName) || {
            category: cat,
            units: 0,
            revenue: 0,
            buyers: new Set<string>(),
          };
          pEntry.units += 1;
          pEntry.revenue += amt;
          if (ev.userId) pEntry.buyers.add(ev.userId);
          productMap.set(ev.productName, pEntry);
        }

        if (ev.district) {
          const dEntry = districtMap.get(ev.district) || { orders: 0, revenue: 0 };
          dEntry.orders += 1;
          dEntry.revenue += amt;
          districtMap.set(ev.district, dEntry);
        }

        const pm = ev.paymentMethod || 'CASH';
        const pmEntry = paymentMap.get(pm) || { completed: 0, abandoned: 0 };
        pmEntry.completed += 1;
        paymentMap.set(pm, pmEntry);
        seenOrderIds.add(ev.id);
        break;
      }
      case 'order_cancelled':
        cancelledOrders += 1;
        break;
      case 'session_end': {
        totalEndSessions += 1;
        const dur = ev.durationSec || 0;
        if (dur > 0 && dur < 20) {
          quickExitsUnder20s += 1;
          bounceDurationSum += dur;
          bounceDurationCount += 1;
          const scr = ev.screen || 'Catálogo';
          exitScreenMap.set(scr, (exitScreenMap.get(scr) || 0) + 1);
        } else if (!completedSessions.has(ev.sessionId) && dur > 0) {
          bounceDurationSum += dur;
          bounceDurationCount += 1;
          const scr = ev.screen || 'Catálogo';
          exitScreenMap.set(scr, (exitScreenMap.get(scr) || 0) + 1);
        }
        break;
      }
    }
  });

  // En modo REAL, complementar ventas/productos/distritos con pedidos reales existentes en SQLite/Firestore
  const realComboMap = new Map<string, { count: number; totalTicket: number }>();
  if (mode === 'REAL' && realOrders.length > 0 && completedOrders === 0) {
    realOrders.forEach((ord) => {
      if (ord.status === 'CANCELLED') {
        cancelledOrders += 1;
        return;
      }
      completedOrders += 1;
      totalRevenue += ord.totalAmount;

      const dt = new Date(ord.createdAt);
      const hr = Math.min(23, Math.max(6, dt.getHours()));
      const wd = dt.getDay();
      const hb = hourlyMap.get(hr)!;
      hb.orders += 1;
      hb.revenue += ord.totalAmount;
      const wb = weekdayMap.get(wd)!;
      wb.orders += 1;
      wb.revenue += ord.totalAmount;

      const cat = ord.category || 'WATER';
      const cEntry = categoryMap.get(cat) || { orders: 0, revenue: 0 };
      cEntry.orders += 1;
      cEntry.revenue += ord.totalAmount;
      categoryMap.set(cat, cEntry);

      ord.items.forEach((item) => {
        const pEntry = productMap.get(item.name) || {
          category: cat,
          units: 0,
          revenue: 0,
          buyers: new Set<string>(),
        };
        pEntry.units += item.quantity;
        pEntry.revenue += item.quantity * item.unitPrice;
        pEntry.buyers.add(ord.userId || ord.customerId || ord.customerName);
        productMap.set(item.name, pEntry);
      });

      if (ord.items.length >= 2) {
        const pair = [ord.items[0].name, ord.items[1].name].sort().join(' + ');
        const prev = realComboMap.get(pair) || { count: 0, totalTicket: 0 };
        realComboMap.set(pair, {
          count: prev.count + 1,
          totalTicket: prev.totalTicket + ord.totalAmount,
        });
      }

      if (ord.district) {
        const dEntry = districtMap.get(ord.district) || { orders: 0, revenue: 0 };
        dEntry.orders += 1;
        dEntry.revenue += ord.totalAmount;
        districtMap.set(ord.district, dEntry);
      }

      const pm = ord.paymentMethod || 'CASH';
      const pmEntry = paymentMap.get(pm) || { completed: 0, abandoned: 0 };
      pmEntry.completed += 1;
      paymentMap.set(pm, pmEntry);
    });
  }

  // Construcción del embudo
  const totalSessions = Math.max(openSessions.size, completedOrders);
  const rawSteps = [
    { key: 'open', label: 'Abrieron la app', count: totalSessions },
    {
      key: 'browse',
      label: 'Exploraron productos',
      count: Math.max(browseSessions.size, completedOrders),
    },
    {
      key: 'cart',
      label: 'Agregaron al carrito',
      count: Math.max(cartSessions.size, completedOrders),
    },
    {
      key: 'checkout',
      label: 'Abrieron resumen de pago',
      count: Math.max(checkoutSessions.size, completedOrders),
    },
    {
      key: 'bought',
      label: 'Completaron pedido',
      count: Math.max(completedSessions.size, completedOrders),
    },
  ];

  const baseCount = Math.max(1, rawSteps[0].count);
  const funnel: FunnelStepMetric[] = rawSteps.map((st, idx) => {
    const prevCount = idx === 0 ? st.count : Math.max(1, rawSteps[idx - 1].count);
    const dropOffFromPrev =
      idx === 0 ? 0 : Math.max(0, Math.round(((prevCount - st.count) / prevCount) * 100));
    return {
      key: st.key,
      label: st.label,
      count: st.count,
      percentOfStart: Math.min(100, Math.round((st.count / baseCount) * 100)),
      dropOffFromPrev,
    };
  });

  let biggestLeak: BehavioralAnalyticsReport['biggestLeak'] = null;
  for (let i = 1; i < funnel.length; i++) {
    if (!biggestLeak || funnel[i].dropOffFromPrev > biggestLeak.dropPercent) {
      biggestLeak = {
        fromLabel: funnel[i - 1].label,
        toLabel: funnel[i].label,
        dropPercent: funnel[i].dropOffFromPrev,
      };
    }
  }

  // Horas pico y horas muertas
  const hourlySales = Array.from(hourlyMap.values());
  const sortedByOrdersDesc = [...hourlySales].sort((a, b) => b.orders - a.orders);
  const peakHours = sortedByOrdersDesc.slice(0, 3).map((h) => h.hour).sort((a, b) => a - b);
  const businessHours = hourlySales.filter((h) => h.hour >= 8 && h.hour <= 21);
  const sortedSlowAsc = [...businessHours].sort((a, b) => a.orders - b.orders);
  const slowHours = sortedSlowAsc.slice(0, 3).map((h) => h.hour).sort((a, b) => a - b);

  const peakHoursSummary =
    completedOrders > 0
      ? peakHours.map((h) => `${String(h).padStart(2, '0')}:00`).join(', ')
      : 'Sin suficientes datos aún';
  const slowHoursSummary =
    completedOrders > 0
      ? slowHours.map((h) => `${String(h).padStart(2, '0')}:00`).join(', ')
      : 'Sin suficientes datos aún';

  // Días de la semana ordenados Lun..Dom
  const weekdayOrder = [1, 2, 3, 4, 5, 6, 0];
  const weekdaySales = weekdayOrder.map((idx) => weekdayMap.get(idx)!);

  // Ranking de productos y categorías
  const topProducts: TopProductMetric[] = Array.from(productMap.entries())
    .map(([name, info]) => ({
      name,
      category: info.category,
      units: info.units,
      revenue: info.revenue,
      sharePercent: totalRevenue > 0 ? Math.round((info.revenue / totalRevenue) * 100) : 0,
      uniqueBuyers: info.buyers.size,
    }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  const categoryBreakdown: CategoryMetric[] = Array.from(categoryMap.entries())
    .map(([category, info]) => ({
      category,
      label: CATEGORY_LABELS[category] || category,
      orders: info.orders,
      revenue: info.revenue,
      sharePercent: totalRevenue > 0 ? Math.round((info.revenue / totalRevenue) * 100) : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  // Búsquedas sin resultado (nuevos productos sugeridos)
  const missedDemandSearches: MissedSearchMetric[] = Array.from(missedSearchMap.entries())
    .map(([query, count]) => {
      const lower = query.toLowerCase();
      const suggestedCategory = lower.includes('gas') || lower.includes('válvula')
        ? 'Gas GLP'
        : lower.includes('pan')
        ? 'Panadería'
        : lower.includes('alcohol') || lower.includes('jabón') || lower.includes('detergente')
        ? 'Limpieza'
        : 'Agua';
      return { query, count, suggestedCategory };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  // Combos sugeridos
  const suggestedCombos =
    mode === 'SIMULATED' && simulation
      ? simulation.comboPairs
      : Array.from(realComboMap.entries())
          .map(([pair, data]) => ({
            pair,
            count: data.count,
            avgTicket: data.totalTicket / Math.max(1, data.count),
          }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 5);

  // Segmentación de clientes
  const customerSegments: CustomerSegmentMetric[] = [];
  let totalClients = 0;
  let activeBuyers = 0;

  if (mode === 'SIMULATED' && simulation) {
    totalClients = simulation.clients.length;
    activeBuyers = simulation.clients.filter((c) => c.ordersCount > 0).length;

    const byPersona = new Map<CustomerPersonaType, SimulatedClientProfile[]>();
    simulation.clients.forEach((c) => {
      const list = byPersona.get(c.persona) || [];
      list.push(c);
      byPersona.set(c.persona, list);
    });

    (Object.keys(PERSONA_META) as CustomerPersonaType[]).forEach((persona) => {
      const list = byPersona.get(persona) || [];
      if (list.length === 0) return;
      const segOrders = list.reduce((s, c) => s + c.ordersCount, 0);
      const segRev = list.reduce((s, c) => s + c.totalSpent, 0);
      const prodFreq = new Map<string, number>();
      list.forEach((c) => prodFreq.set(c.favoriteProduct, (prodFreq.get(c.favoriteProduct) || 0) + 1));
      const topProd =
        Array.from(prodFreq.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Catálogo general';

      customerSegments.push({
        persona,
        label: PERSONA_META[persona].label,
        description: PERSONA_META[persona].description,
        clientsCount: list.length,
        clientsShare: Math.round((list.length / Math.max(1, totalClients)) * 100),
        ordersCount: segOrders,
        totalRevenue: segRev,
        revenueShare: totalRevenue > 0 ? Math.round((segRev / totalRevenue) * 100) : 0,
        avgTicket: segOrders > 0 ? segRev / segOrders : 0,
        topProduct: topProd,
        color: PERSONA_META[persona].color,
      });
    });
    customerSegments.sort((a, b) => b.totalRevenue - a.totalRevenue);
  } else {
    // Segmentación básica a partir de clientes y pedidos reales
    const buyerMap = new Map<string, { orders: number; spent: number; topProd: string }>();
    realOrders.forEach((o) => {
      if (o.status === 'CANCELLED') return;
      const key = o.userId || o.customerId || o.customerName;
      const prev = buyerMap.get(key) || {
        orders: 0,
        spent: 0,
        topProd: o.items[0]?.name || 'Producto',
      };
      prev.orders += 1;
      prev.spent += o.totalAmount;
      buyerMap.set(key, prev);
    });
    totalClients = Math.max(realCustomers.length, buyerMap.size);
    activeBuyers = buyerMap.size;

    const frequent = Array.from(buyerMap.values()).filter((b) => b.orders >= 2);
    const single = Array.from(buyerMap.values()).filter((b) => b.orders === 1);
    const noBuy = Math.max(0, totalClients - activeBuyers);

    if (frequent.length > 0) {
      const rev = frequent.reduce((s, b) => s + b.spent, 0);
      const ords = frequent.reduce((s, b) => s + b.orders, 0);
      customerSegments.push({
        persona: 'FREQUENT_HOME',
        label: 'Clientes recurrentes (2+ pedidos)',
        description: 'Base más rentable con recompra comprobada.',
        clientsCount: frequent.length,
        clientsShare: Math.round((frequent.length / Math.max(1, totalClients)) * 100),
        ordersCount: ords,
        totalRevenue: rev,
        revenueShare: totalRevenue > 0 ? Math.round((rev / totalRevenue) * 100) : 0,
        avgTicket: ords > 0 ? rev / ords : 0,
        topProduct: frequent[0].topProd,
        color: '#059669',
      });
    }
    if (single.length > 0) {
      const rev = single.reduce((s, b) => s + b.spent, 0);
      customerSegments.push({
        persona: 'IMPULSE_FAST',
        label: 'Compradores de 1 pedido',
        description: 'Clientes nuevos con potencial de pasar a recurrentes.',
        clientsCount: single.length,
        clientsShare: Math.round((single.length / Math.max(1, totalClients)) * 100),
        ordersCount: single.length,
        totalRevenue: rev,
        revenueShare: totalRevenue > 0 ? Math.round((rev / totalRevenue) * 100) : 0,
        avgTicket: rev / single.length,
        topProduct: single[0].topProd,
        color: '#2563EB',
      });
    }
    if (noBuy > 0) {
      customerSegments.push({
        persona: 'WINDOW_SHOPPER',
        label: 'Registrados sin pedido aún',
        description: 'Aún no concretan su primera compra.',
        clientsCount: noBuy,
        clientsShare: Math.round((noBuy / Math.max(1, totalClients)) * 100),
        ordersCount: 0,
        totalRevenue: 0,
        revenueShare: 0,
        avgTicket: 0,
        topProduct: 'Sin compras',
        color: '#64748B',
      });
    }
  }

  // Motivos de abandono y pantallas de salida
  const reasons = Array.from(abandonReasonMap.entries())
    .map(([label, count]) => ({
      label,
      count,
      percent: Math.round((count / Math.max(1, abandonedCheckouts)) * 100),
    }))
    .sort((a, b) => b.count - a.count);

  const totalExitTracked = Array.from(exitScreenMap.values()).reduce((s, v) => s + v, 0);
  const exitScreens = Array.from(exitScreenMap.entries())
    .map(([screen, count]) => ({
      screen,
      count,
      percent: Math.round((count / Math.max(1, totalExitTracked)) * 100),
    }))
    .sort((a, b) => b.count - a.count);

  const topDistricts = Array.from(districtMap.entries())
    .map(([district, info]) => ({ district, orders: info.orders, revenue: info.revenue }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const paymentBreakdown: PaymentConversionMetric[] = Array.from(paymentMap.entries())
    .map(([method, info]) => {
      const total = info.completed + info.abandoned;
      return {
        method,
        label: PAYMENT_LABELS[method] || method,
        completed: info.completed,
        abandoned: info.abandoned,
        abandonRate: total > 0 ? Math.round((info.abandoned / total) * 100) : 0,
      };
    })
    .sort((a, b) => b.completed - a.completed);

  const checkoutAttempts = completedOrders + abandonedCheckouts;
  const abandonmentRate =
    checkoutAttempts > 0 ? Math.round((abandonedCheckouts / checkoutAttempts) * 100) : 0;
  const quickExitRate =
    totalEndSessions > 0 ? Math.round((quickExitsUnder20s / totalEndSessions) * 100) : 0;
  const conversionRate =
    totalSessions > 0 ? Math.round((completedOrders / totalSessions) * 100) : 0;
  const avgTicket = completedOrders > 0 ? totalRevenue / completedOrders : 0;

  // Motor de recomendaciones estratégicas generadas a partir de los datos reales o simulados
  const recommendations: StrategicRecommendation[] = [];

  const yapeMetric = paymentBreakdown.find((p) => p.method === 'YAPE_PLIN');
  if (yapeMetric && yapeMetric.abandonRate >= 30) {
    recommendations.push({
      id: 'rec-yape',
      tag: 'UX',
      priority: 'ALTA',
      title: `El ${yapeMetric.abandonRate}% abandona al pagar con Yape/Plin`,
      detail:
        'Salir de la app para capturar comprobante frena la compra. Deja confirmar el pedido en 1 toque y permitir subir la captura después desde Mis Pedidos o al recibir.',
      impact: `Recuperaría hasta S/ ${Math.round(lostRevenueEstimate * 0.4).toFixed(0)} en ventas perdidas`,
    });
  } else if (abandonmentRate >= 25) {
    recommendations.push({
      id: 'rec-checkout',
      tag: 'UX',
      priority: 'ALTA',
      title: `Abandono de carrito en ${abandonmentRate}%`,
      detail:
        reasons[0]
          ? `Principal freno detectado: "${reasons[0].label}" (${reasons[0].percent}%). Simplifica ese paso en el resumen de compra.`
          : 'Reduce campos obligatorios antes de confirmar el pedido para cerrar más carritos.',
      impact: `S/ ${Math.round(lostRevenueEstimate).toFixed(0)} en carritos sin concluir`,
    });
  }

  if (missedDemandSearches.length > 0) {
    const topMissed = missedDemandSearches.slice(0, 2).map((m) => m.query).join(' y ');
    recommendations.push({
      id: 'rec-new-products',
      tag: 'PRODUCTO',
      priority: 'ALTA',
      title: `Agrega nuevos productos que la gente ya busca`,
      detail: `Los clientes escribieron "${topMissed}" y no encontraron resultados. Incorporar esos formatos amplía conversión sin gastar en publicidad.`,
      impact: `${missedDemandSearches.reduce((s, m) => s + m.count, 0)} búsquedas sin cubrir`,
    });
  }

  const b2bSeg = customerSegments.find((s) => s.persona === 'B2B_VOLUME');
  if (b2bSeg && b2bSeg.revenueShare >= 25) {
    recommendations.push({
      id: 'rec-b2b',
      tag: 'CLIENTES',
      priority: 'ALTA',
      title: `Negocios y bodegas generan el ${b2bSeg.revenueShare}% de tus ingresos`,
      detail: `Solo son el ${b2bSeg.clientsShare}% de tus clientes, con ticket promedio de S/ ${b2bSeg.avgTicket.toFixed(0)}. Crea precios por volumen o reposición programada semanal para fidelizar bodegas y restaurantes.`,
      impact: 'Protege tu mayor fuente de ingresos',
    });
  }

  const topProd = topProducts[0];
  if (topProd) {
    recommendations.push({
      id: 'rec-hero-product',
      tag: 'PRODUCTO',
      priority: 'MEDIA',
      title: `Impulsa combos alrededor de "${topProd.name}"`,
      detail:
        suggestedCombos[0]
          ? `Es tu producto líder (${topProd.sharePercent}% de ingresos). El combo más natural es "${suggestedCombos[0].pair}" (ticket medio S/ ${suggestedCombos[0].avgTicket.toFixed(0)}).`
          : `Representa el ${topProd.sharePercent}% de tus ventas. Destácalo primero en la barra rápida y ofrécelo en pack ahorro.`,
      impact: 'Sube el ticket promedio por envío',
    });
  }

  if (completedOrders > 0 && slowHours.length > 0) {
    recommendations.push({
      id: 'rec-hours',
      tag: 'HORARIO',
      priority: 'MEDIA',
      title: `Ventas lentas cerca de ${slowHoursSummary}`,
      detail: `Tus picos están en ${peakHoursSummary}. Envía promociones o recordatorios de reposición 30 minutos antes de las horas lentas (ej. "Envío prioritario de tarde") para nivelar la flota.`,
      impact: 'Aprovecha choferes ociosos en horario valle',
    });
  }

  const atRiskSeg = customerSegments.find((s) => s.persona === 'AT_RISK');
  if (atRiskSeg && atRiskSeg.clientsCount > 0) {
    recommendations.push({
      id: 'rec-churn',
      tag: 'CLIENTES',
      priority: 'MEDIA',
      title: `${atRiskSeg.clientsCount} clientes llevan +14 días sin comprar`,
      detail:
        'Un mensaje corto por WhatsApp ofreciendo repetir su pedido habitual recupera entre el 20% y 30% de clientes dormidos a costo cero.',
      impact: 'Reactivación rápida de cartera',
    });
  }

  if (recommendations.length === 0) {
    recommendations.push({
      id: 'rec-start',
      tag: 'UX',
      priority: 'MEDIA',
      title: 'Activa la simulación de 100 clientes o registra actividad real',
      detail:
        'Usa la app como cliente (buscar, agregar al carrito, abrir pago o confirmar) o toca "Simulación 100 clientes" arriba para explorar el comportamiento completo.',
      impact: 'Diagnóstico inmediato',
    });
  }

  return {
    mode,
    generatedAt: simulation?.generatedAt || new Date().toISOString(),
    totalClients,
    activeBuyers,
    totalSessions,
    completedOrders,
    cancelledOrders,
    totalRevenue,
    avgTicket,
    conversionRate,
    funnel,
    biggestLeak,
    hourlySales,
    peakHoursSummary,
    slowHoursSummary,
    weekdaySales,
    abandonment: {
      abandonedCheckouts,
      abandonmentRate,
      lostRevenueEstimate,
      quickExitsUnder20s,
      quickExitRate,
      avgBuySessionSec:
        buyDurationCount > 0 ? Math.round(buyDurationSum / buyDurationCount) : 0,
      avgBounceSessionSec:
        bounceDurationCount > 0 ? Math.round(bounceDurationSum / bounceDurationCount) : 0,
      reasons,
      exitScreens,
    },
    topProducts,
    categoryBreakdown,
    missedDemandSearches,
    suggestedCombos,
    customerSegments,
    topDistricts,
    paymentBreakdown,
    recommendations,
  };
};
