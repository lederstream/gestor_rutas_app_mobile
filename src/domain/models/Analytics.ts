import { PaymentMethod, ProductCategory } from './Order';

export type AnalyticsEventType =
  | 'app_open'
  | 'screen_view'
  | 'category_tap'
  | 'product_search'
  | 'add_to_cart'
  | 'remove_from_cart'
  | 'checkout_opened'
  | 'checkout_abandoned'
  | 'order_completed'
  | 'order_cancelled'
  | 'session_end';

export type CustomerPersonaType =
  | 'FREQUENT_HOME'
  | 'B2B_VOLUME'
  | 'IMPULSE_FAST'
  | 'CHECKOUT_DROPPER'
  | 'WINDOW_SHOPPER'
  | 'AT_RISK';

export interface AnalyticsEvent {
  id: string;
  sessionId: string;
  userId?: string;
  eventType: AnalyticsEventType;
  screen?: string;
  category?: ProductCategory | string;
  productName?: string;
  searchQuery?: string;
  amount?: number;
  durationSec?: number;
  paymentMethod?: PaymentMethod | string;
  reason?: string;
  zeroResults?: boolean;
  district?: string;
  createdAt: string;
}

export interface SimulatedClientProfile {
  id: string;
  name: string;
  district: string;
  persona: CustomerPersonaType;
  sessionsCount: number;
  ordersCount: number;
  abandonedCount: number;
  totalSpent: number;
  avgSessionSec: number;
  favoriteCategory: ProductCategory;
  favoriteProduct: string;
  daysSinceLastOrder: number | null;
  preferredPayment: PaymentMethod;
}

export interface SimulationDataset {
  generatedAt: string;
  daysWindow: number;
  clients: SimulatedClientProfile[];
  events: AnalyticsEvent[];
  comboPairs: Array<{ pair: string; count: number; avgTicket: number }>;
}

export interface FunnelStepMetric {
  key: string;
  label: string;
  count: number;
  percentOfStart: number;
  dropOffFromPrev: number;
}

export interface HourlyMetric {
  hour: number;
  label: string;
  sessions: number;
  orders: number;
  revenue: number;
  abandoned: number;
}

export interface WeekdayMetric {
  dayIndex: number;
  label: string;
  orders: number;
  revenue: number;
  abandoned: number;
}

export interface TopProductMetric {
  name: string;
  category: ProductCategory | string;
  units: number;
  revenue: number;
  sharePercent: number;
  uniqueBuyers: number;
}

export interface CategoryMetric {
  category: ProductCategory | string;
  label: string;
  orders: number;
  revenue: number;
  sharePercent: number;
}

export interface MissedSearchMetric {
  query: string;
  count: number;
  suggestedCategory: string;
}

export interface CustomerSegmentMetric {
  persona: CustomerPersonaType;
  label: string;
  description: string;
  clientsCount: number;
  clientsShare: number;
  ordersCount: number;
  totalRevenue: number;
  revenueShare: number;
  avgTicket: number;
  topProduct: string;
  color: string;
}

export interface PaymentConversionMetric {
  method: string;
  label: string;
  completed: number;
  abandoned: number;
  abandonRate: number;
}

export interface StrategicRecommendation {
  id: string;
  tag: 'UX' | 'PRODUCTO' | 'CLIENTES' | 'HORARIO';
  priority: 'ALTA' | 'MEDIA';
  title: string;
  detail: string;
  impact: string;
}

export interface BehavioralAnalyticsReport {
  mode: 'REAL' | 'SIMULATED';
  generatedAt: string;
  totalClients: number;
  activeBuyers: number;
  totalSessions: number;
  completedOrders: number;
  cancelledOrders: number;
  totalRevenue: number;
  avgTicket: number;
  conversionRate: number;
  funnel: FunnelStepMetric[];
  biggestLeak: {
    fromLabel: string;
    toLabel: string;
    dropPercent: number;
  } | null;
  hourlySales: HourlyMetric[];
  peakHoursSummary: string;
  slowHoursSummary: string;
  weekdaySales: WeekdayMetric[];
  abandonment: {
    abandonedCheckouts: number;
    abandonmentRate: number;
    lostRevenueEstimate: number;
    quickExitsUnder20s: number;
    quickExitRate: number;
    avgBuySessionSec: number;
    avgBounceSessionSec: number;
    reasons: Array<{ label: string; count: number; percent: number }>;
    exitScreens: Array<{ screen: string; count: number; percent: number }>;
  };
  topProducts: TopProductMetric[];
  categoryBreakdown: CategoryMetric[];
  missedDemandSearches: MissedSearchMetric[];
  suggestedCombos: Array<{ pair: string; count: number; avgTicket: number }>;
  customerSegments: CustomerSegmentMetric[];
  topDistricts: Array<{ district: string; orders: number; revenue: number }>;
  paymentBreakdown: PaymentConversionMetric[];
  recommendations: StrategicRecommendation[];
}
