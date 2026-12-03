import { Order, OrderStatus, SyncStatus } from '../models/Order';

export interface IOrderRepository {
  init(): Promise<void>;
  getAllOrders(): Promise<Order[]>;
  getOrdersByUserId(userId: string): Promise<Order[]>;
  getOrderById(id: string): Promise<Order | null>;
  getUnsyncedOrders(): Promise<Order[]>;
  createOrder(order: Order): Promise<void>;
  updateOrder(order: Order): Promise<void>;
  updateStatus(id: string, status: OrderStatus | string): Promise<void>;
  markOrderAsSynced(id: string, evidenceUrl?: string): Promise<void>;
  markOrderSyncStatus(id: string, syncStatus: SyncStatus, errorMessage?: string): Promise<void>;
  upsertCloudOrders(cloudOrders: Order[]): Promise<void>;
  reconcileCloudOrders(
    cloudOrders: Order[],
    scope?: { userId?: string; role?: string }
  ): Promise<void>;
  getPendingDeletions(): Promise<string[]>;
  removePendingDeletion(id: string): Promise<void>;
  deleteOrder(id: string): Promise<void>;
  clearSyncedOrders(): Promise<void>;
  clearAllOrders(): Promise<void>;
}
