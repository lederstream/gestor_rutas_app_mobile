export type OrderStatus = 'PENDING' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED';

export type OrderPriority = 'URGENT' | 'HIGH' | 'NORMAL';

export type SyncStatus = 'PENDING' | 'SYNCING' | 'SYNCED' | 'ERROR';

export type ProductCategory =
  | 'WATER'
  | 'GAS'
  | 'BAKERY'
  | 'CLEANING'
  | 'GENERAL'
  | 'FOOD'
  | 'SERVICES'
  | 'PARCEL'
  | 'OTHER'
  | string;

export type PaymentMethod = 'CASH' | 'YAPE_PLIN' | 'CARD_POS' | 'TRANSFER';

export type PaymentStatus = 'PAID' | 'PENDING';

export interface OrderItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  unit?: string;
}

export interface Order {
  id: string;
  orderCode: string;
  userId?: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  district: string;
  addressReference?: string;
  category: ProductCategory;
  items: OrderItem[];
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  priority: OrderPriority;
  status: OrderStatus;
  scheduledTime?: string;
  notes?: string;
  driverAssigned?: string;
  latitude?: number;
  longitude?: number;
  amountPaid?: number;
  changeDue?: number;
  returnedContainers?: number;
  deliveredContainers?: number;
  deliveryNotes?: string;
  rating?: number;
  evidenceUri?: string;
  evidenceUrl?: string;
  synced?: boolean;
  syncStatus?: SyncStatus;
  lastSyncError?: string;
  createdAt: string;
  updatedAt?: string;
  deliveredAt?: string;
}

export interface OrderFilter {
  status: OrderStatus | 'ALL';
  category: ProductCategory | 'ALL';
  priority: OrderPriority | 'ALL';
  district: string | 'ALL';
  searchQuery: string;
}

export interface OrderStatistics {
  totalOrders: number;
  pendingOrders: number;
  inTransitOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  totalRevenue: number;
  pendingCollection: number;
  completedDeliveriesRate: number;
}

export interface RouteLoadItem {
  category: ProductCategory;
  label: string;
  totalQuantity: number;
  unit: string;
}
