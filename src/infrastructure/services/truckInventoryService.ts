import AsyncStorage from '@react-native-async-storage/async-storage';
import { OrderItem } from '../../domain/models/Order';
import { Product } from '../../domain/models/Product';

const STORAGE_PREFIX = '@gestor_rutas_truck_inventory_v1_';

export interface TruckShiftInventory {
  driverKey: string;
  shiftDate: string; // YYYY-MM-DD
  initialStock: Record<string, number>; // productId -> unidades cargadas al iniciar turno
  soldStock: Record<string, number>;    // productId -> unidades entregadas o vendidas al paso
  returnedEmpties: number;
  streetSalesCount: number;
  streetSalesTotal: number;
  updatedAt: string;
}

const getTodayKey = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const createEmptyInventory = (driverKey: string): TruckShiftInventory => ({
  driverKey,
  shiftDate: getTodayKey(),
  initialStock: {},
  soldStock: {},
  returnedEmpties: 0,
  streetSalesCount: 0,
  streetSalesTotal: 0,
  updatedAt: new Date().toISOString(),
});

class TruckInventoryService {
  private storageKey(driverKey: string): string {
    return `${STORAGE_PREFIX}${driverKey || 'default'}`;
  }

  async loadInventory(driverKey: string): Promise<TruckShiftInventory> {
    const today = getTodayKey();
    try {
      const raw = await AsyncStorage.getItem(this.storageKey(driverKey));
      if (!raw) return createEmptyInventory(driverKey);
      const parsed = JSON.parse(raw) as TruckShiftInventory;
      if (parsed.shiftDate !== today) {
        // Nuevo día: reinicia automáticamente contadores de turno
        const fresh = createEmptyInventory(driverKey);
        await this.saveInventory(fresh);
        return fresh;
      }
      return parsed;
    } catch {
      return createEmptyInventory(driverKey);
    }
  }

  async saveInventory(inv: TruckShiftInventory): Promise<void> {
    const updated: TruckShiftInventory = {
      ...inv,
      updatedAt: new Date().toISOString(),
    };
    try {
      await AsyncStorage.setItem(this.storageKey(inv.driverKey), JSON.stringify(updated));
    } catch (err) {
      console.warn('truckInventoryService.saveInventory:', err);
    }
  }

  async setInitialStock(
    driverKey: string,
    stockMap: Record<string, number>
  ): Promise<TruckShiftInventory> {
    const current = await this.loadInventory(driverKey);
    const cleaned: Record<string, number> = {};
    Object.entries(stockMap).forEach(([pid, qty]) => {
      if (qty > 0) cleaned[pid] = Math.round(qty);
    });
    const next: TruckShiftInventory = {
      ...current,
      initialStock: cleaned,
      updatedAt: new Date().toISOString(),
    };
    await this.saveInventory(next);
    return next;
  }

  async recordSaleOrDelivery(params: {
    driverKey: string;
    items: OrderItem[];
    catalog: Product[];
    isStreetSale?: boolean;
    totalAmount?: number;
    returnedEmpties?: number;
  }): Promise<TruckShiftInventory> {
    const {
      driverKey,
      items,
      catalog,
      isStreetSale = false,
      totalAmount = 0,
      returnedEmpties = 0,
    } = params;
    const current = await this.loadInventory(driverKey);
    const nextSold = { ...current.soldStock };

    items.forEach((it) => {
      const matched = catalog.find(
        (p) => p.name.trim().toLowerCase() === it.name.trim().toLowerCase()
      );
      const key = matched ? matched.id : it.id;
      nextSold[key] = (nextSold[key] || 0) + (it.quantity || 1);
    });

    const next: TruckShiftInventory = {
      ...current,
      soldStock: nextSold,
      returnedEmpties: current.returnedEmpties + Math.max(0, returnedEmpties),
      streetSalesCount: current.streetSalesCount + (isStreetSale ? 1 : 0),
      streetSalesTotal: current.streetSalesTotal + (isStreetSale ? totalAmount : 0),
      updatedAt: new Date().toISOString(),
    };
    await this.saveInventory(next);
    return next;
  }

  async resetShift(driverKey: string): Promise<TruckShiftInventory> {
    const fresh = createEmptyInventory(driverKey);
    await this.saveInventory(fresh);
    return fresh;
  }

  getRemainingUnits(inv: TruckShiftInventory, productId: string): number {
    const loaded = inv.initialStock[productId] || 0;
    const sold = inv.soldStock[productId] || 0;
    return Math.max(0, loaded - sold);
  }

  hasLoadedShiftStock(inv: TruckShiftInventory): boolean {
    return Object.values(inv.initialStock).some((q) => q > 0);
  }
}

export const truckInventoryService = new TruckInventoryService();
