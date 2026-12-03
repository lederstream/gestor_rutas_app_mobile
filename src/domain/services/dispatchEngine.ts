import { Order, OrderItem, ProductCategory } from '../models/Order';
import { Product } from '../models/Product';
import { UserAccount } from '../models/User';

export interface DriverEligibilityResult {
  driver: UserAccount;
  eligible: boolean;
  reason?: string;
  currentWeightKg: number;
  maxWeightKg: number;
  projectedWeightKg: number;
  utilizationPercent: number;
  activeStops: number;
  maxStops: number;
  score: number;
}

export interface PlannedDispatchGroup {
  category: ProductCategory;
  categoriesIncluded: ProductCategory[];
  truckLabel: string;
  driverName: string;
  driverId?: string;
  returnableNotice?: string;
  items: Array<{ product: Product; quantity: number; subtotal: number }>;
  totalAmount: number;
  estimatedWeightKg: number;
  isUnassigned?: boolean;
  splitReason?: string;
}

/**
 * Estima el peso real (kg) de un ítem usando weightKg del catálogo si existe,
 * o una aproximación segura por presentación.
 */
export const estimateItemWeightKg = (
  name: string,
  unit?: string,
  explicitWeightKg?: number
): number => {
  if (typeof explicitWeightKg === 'number' && explicitWeightKg > 0) {
    return explicitWeightKg;
  }
  const text = `${name} ${unit || ''}`.toLowerCase();
  if (text.includes('45kg') || text.includes('45k')) return 85;
  if (text.includes('50kg') || text.includes('50k')) return 50;
  if (text.includes('20l')) return 20.5;
  if (text.includes('10kg') || text.includes('10k')) return 19;
  if (text.includes('15kg') || text.includes('15k')) return 15;
  if (text.includes('7l')) return 7.2;
  if (text.includes('4l')) return 4.4;
  return 2.5;
};

/**
 * Calcula el peso total (kg) de una lista de ítems de pedido.
 */
export const calculateItemsWeightKg = (
  items: OrderItem[],
  catalog: Product[] = []
): number => {
  let total = 0;
  items.forEach((item) => {
    const match = catalog.find(
      (p) => p.name.trim().toLowerCase() === item.name.trim().toLowerCase()
    );
    const unitWeight = estimateItemWeightKg(item.name, item.unit, match?.weightKg);
    total += unitWeight * (item.quantity || 1);
  });
  return Math.round(total * 10) / 10;
};

/**
 * Calcula únicamente la carga física activa que sigue a bordo del vehículo
 * (solo PENDING e IN_TRANSIT; excluye DELIVERED y CANCELLED).
 */
export const calculateActiveTruckPayloadKg = (
  orders: Order[],
  catalog: Product[] = []
): number => {
  let total = 0;
  orders.forEach((order) => {
    if (order.status === 'PENDING' || order.status === 'IN_TRANSIT') {
      total += calculateItemsWeightKg(order.items || [], catalog);
    }
  });
  return Math.round(total);
};

/**
 * Obtiene las categorías habilitadas de una unidad respetando la regla estricta de seguridad:
 * Gas GLP siempre viaja en unidad exclusiva (normativa Osinergmin).
 */
export const getDriverAllowedCategories = (driver: UserAccount): ProductCategory[] => {
  const raw =
    driver.allowedCategories && driver.allowedCategories.length > 0
      ? driver.allowedCategories
      : [driver.specialtyCategory || 'WATER'];

  if (raw.includes('GAS')) {
    return ['GAS'];
  }
  return Array.from(new Set(raw));
};

/**
 * Regla de compatibilidad de seguridad y sanidad entre dos rubros dentro del mismo vehículo:
 * - GAS: exclusivo, nunca se mezcla con ningún otro rubro.
 * - CLEANING (químicos): nunca junto a alimentos/agua salvo compartimento cerrado separado.
 * - WATER + BAKERY: compatibles (consumo humano) para consolidar viajes y ahorrar combustible.
 */
export const areCategoriesCompatibleOnSameVehicle = (
  catA: ProductCategory,
  catB: ProductCategory,
  hasSealedCompartment: boolean = false
): boolean => {
  if (catA === catB) return true;
  if (catA === 'GAS' || catB === 'GAS') return false;

  const foodOrDrink = new Set<ProductCategory>(['WATER', 'BAKERY', 'FOOD']);
  const isAChemical = catA === 'CLEANING';
  const isBChemical = catB === 'CLEANING';

  if ((isAChemical && foodOrDrink.has(catB)) || (isBChemical && foodOrDrink.has(catA))) {
    return Boolean(hasSealedCompartment);
  }

  return true;
};

export const getActiveOrdersForDriver = (
  driver: UserAccount,
  allOrders: Order[]
): Order[] => {
  const driverNameLower = driver.name.trim().toLowerCase();
  return allOrders.filter(
    (o) =>
      (o.status === 'PENDING' || o.status === 'IN_TRANSIT') &&
      Boolean(o.driverAssigned) &&
      o.driverAssigned!.toLowerCase().includes(driverNameLower)
  );
};

/**
 * Evalúa si un conductor/vehículo puede transportar legal y físicamente un pedido,
 * validando disponibilidad, habilitación de rubro, segregación de carga activa y capacidad en kg.
 */
export const evaluateDriverForOrder = (params: {
  driver: UserAccount;
  orderCategories: ProductCategory[];
  orderWeightKg: number;
  allOrders: Order[];
  catalog?: Product[];
  targetDistrict?: string;
}): DriverEligibilityResult => {
  const {
    driver,
    orderCategories,
    orderWeightKg,
    allOrders,
    catalog = [],
    targetDistrict,
  } = params;

  const maxWeightKg = driver.maxWeightKg && driver.maxWeightKg > 0 ? driver.maxWeightKg : 800;
  const maxStops = driver.maxStops && driver.maxStops > 0 ? driver.maxStops : 25;
  const driverActiveOrders = getActiveOrdersForDriver(driver, allOrders);
  const currentWeightKg = calculateActiveTruckPayloadKg(driverActiveOrders, catalog);
  const projectedWeightKg = Math.round((currentWeightKg + orderWeightKg) * 10) / 10;
  const utilizationPercent = Math.min(100, Math.round((projectedWeightKg / maxWeightKg) * 100));
  const activeStops = driverActiveOrders.length;

  // 1. Disponibilidad operativa
  if (driver.availabilityStatus === 'MAINTENANCE') {
    return {
      driver,
      eligible: false,
      reason: 'Unidad en mantenimiento',
      currentWeightKg,
      maxWeightKg,
      projectedWeightKg,
      utilizationPercent,
      activeStops,
      maxStops,
      score: -100,
    };
  }

  // 2. Habilitación de rubros
  const allowed = getDriverAllowedCategories(driver);
  for (const cat of orderCategories) {
    if (!allowed.includes(cat)) {
      const msg =
        cat === 'GAS'
          ? 'No habilitado para Gas GLP (unidad exclusiva)'
          : `No habilitado para rubro ${cat}`;
      return {
        driver,
        eligible: false,
        reason: msg,
        currentWeightKg,
        maxWeightKg,
        projectedWeightKg,
        utilizationPercent,
        activeStops,
        maxStops,
        score: -80,
      };
    }
  }

  // 3. Compatibilidad entre rubros del mismo pedido y la carga que ya lleva arriba el vehículo
  const existingCategories = Array.from(new Set(driverActiveOrders.map((o) => o.category)));
  const combinedCategories = Array.from(new Set([...existingCategories, ...orderCategories]));
  for (let i = 0; i < combinedCategories.length; i++) {
    for (let j = i + 1; j < combinedCategories.length; j++) {
      if (
        !areCategoriesCompatibleOnSameVehicle(
          combinedCategories[i],
          combinedCategories[j],
          driver.hasSealedCompartment
        )
      ) {
        return {
          driver,
          eligible: false,
          reason: 'Conflicto de seguridad/sanidad con la carga actual',
          currentWeightKg,
          maxWeightKg,
          projectedWeightKg,
          utilizationPercent,
          activeStops,
          maxStops,
          score: -70,
        };
      }
    }
  }

  // 4. Límite físico de peso
  if (projectedWeightKg > maxWeightKg) {
    return {
      driver,
      eligible: false,
      reason: `Excede capacidad (${Math.round(projectedWeightKg)} / ${maxWeightKg} kg)`,
      currentWeightKg,
      maxWeightKg,
      projectedWeightKg,
      utilizationPercent: 100,
      activeStops,
      maxStops,
      score: -50,
    };
  }

  // 5. Límite de paradas por turno
  if (activeStops >= maxStops) {
    return {
      driver,
      eligible: false,
      reason: `Límite de paradas alcanzado (${activeStops}/${maxStops})`,
      currentWeightKg,
      maxWeightKg,
      projectedWeightKg,
      utilizationPercent,
      activeStops,
      maxStops,
      score: -40,
    };
  }

  // 6. Score de eficiencia: prefiere misma zona/distrito + menor saturación + especialidad exacta
  let score = 100 - utilizationPercent;
  if (driver.availabilityStatus === 'AVAILABLE') score += 10;
  if (orderCategories.length === 1 && driver.specialtyCategory === orderCategories[0]) {
    score += 15;
  }
  if (
    targetDistrict &&
    driverActiveOrders.some(
      (o) => o.district.trim().toLowerCase() === targetDistrict.trim().toLowerCase()
    )
  ) {
    score += 25;
  }

  return {
    driver,
    eligible: true,
    currentWeightKg,
    maxWeightKg,
    projectedWeightKg,
    utilizationPercent,
    activeStops,
    maxStops,
    score,
  };
};

const getNoticeForCategories = (cats: ProductCategory[]): string | undefined => {
  if (cats.includes('GAS')) {
    return 'Seguridad GLP: viaja en unidad exclusiva. Ten listo tu balón vacío si aplica canje.';
  }
  if (cats.includes('WATER')) {
    return 'Envases retornables: ten listos tus bidones de 20L vacíos al recibir.';
  }
  if (cats.includes('CLEANING')) {
    return 'Carga de limpieza separada de alimentos para higiene garantizada.';
  }
  return undefined;
};

/**
 * Planifica el despacho de un carrito usando la flota real sincronizada:
 * - Consolida rubros compatibles (ej. Agua + Panadería) en un solo viaje si existe unidad disponible con capacidad.
 * - Separa obligatoriamente Gas GLP y Limpieza por seguridad sanitaria/Osinergmin.
 * - Si no hay unidad con capacidad libre, marca el grupo para cola de siguiente vuelta sin romper el pedido.
 */
export const planCartDispatch = (params: {
  cartItems: Array<{ product: Product; quantity: number; subtotal: number }>;
  drivers: UserAccount[];
  allOrders: Order[];
  catalog: Product[];
  targetDistrict?: string;
}): PlannedDispatchGroup[] => {
  const { cartItems, drivers, allOrders, catalog, targetDistrict } = params;
  if (cartItems.length === 0) return [];

  const activeFleet = drivers.filter((d) => d.role === 'DISTRIBUTOR');

  // Paso 1: Agrupar ítems por categoría base
  const byCat = new Map<
    ProductCategory,
    {
      category: ProductCategory;
      items: Array<{ product: Product; quantity: number; subtotal: number }>;
      totalAmount: number;
      weightKg: number;
    }
  >();

  cartItems.forEach((ci) => {
    const cat = (ci.product.category || 'GENERAL') as ProductCategory;
    const itemWeight =
      estimateItemWeightKg(ci.product.name, ci.product.unit, ci.product.weightKg) * ci.quantity;
    const existing = byCat.get(cat);
    if (existing) {
      existing.items.push(ci);
      existing.totalAmount += ci.subtotal;
      existing.weightKg += itemWeight;
    } else {
      byCat.set(cat, {
        category: cat,
        items: [ci],
        totalAmount: ci.subtotal,
        weightKg: itemWeight,
      });
    }
  });

  // Paso 2: Intentar consolidar rubros compatibles (ej. WATER + BAKERY) en 1 solo viaje si una unidad los soporta juntos
  const buckets = Array.from(byCat.values());
  const consolidatedBuckets: Array<{
    categories: ProductCategory[];
    items: Array<{ product: Product; quantity: number; subtotal: number }>;
    totalAmount: number;
    weightKg: number;
  }> = [];

  buckets.forEach((bucket) => {
    let merged = false;
    for (const target of consolidatedBuckets) {
      const allCompatible = target.categories.every((c) =>
        areCategoriesCompatibleOnSameVehicle(c, bucket.category, false)
      );
      if (!allCompatible) continue;

      const candidateCats = Array.from(new Set([...target.categories, bucket.category]));
      const candidateWeight = target.weightKg + bucket.weightKg;
      const canSingleDriverCarry = activeFleet.some(
        (drv) =>
          evaluateDriverForOrder({
            driver: drv,
            orderCategories: candidateCats,
            orderWeightKg: candidateWeight,
            allOrders,
            catalog,
            targetDistrict,
          }).eligible
      );

      if (canSingleDriverCarry) {
        target.categories = candidateCats;
        target.items.push(...bucket.items);
        target.totalAmount += bucket.totalAmount;
        target.weightKg = Math.round((target.weightKg + bucket.weightKg) * 10) / 10;
        merged = true;
        break;
      }
    }

    if (!merged) {
      consolidatedBuckets.push({
        categories: [bucket.category],
        items: [...bucket.items],
        totalAmount: bucket.totalAmount,
        weightKg: Math.round(bucket.weightKg * 10) / 10,
      });
    }
  });

  // Paso 3: Asignar la mejor unidad disponible a cada grupo resultante
  return consolidatedBuckets.map((grp) => {
    const evaluations = activeFleet
      .map((drv) =>
        evaluateDriverForOrder({
          driver: drv,
          orderCategories: grp.categories,
          orderWeightKg: grp.weightKg,
          allOrders,
          catalog,
          targetDistrict,
        })
      )
      .sort((a, b) => b.score - a.score);

    const best = evaluations.find((ev) => ev.eligible);
    const primaryCat = grp.categories[0];

    if (best) {
      const unitShort = best.driver.vehicleInfo
        ? best.driver.vehicleInfo.split('(')[0].trim()
        : 'Unidad en ruta';
      return {
        category: primaryCat,
        categoriesIncluded: grp.categories,
        truckLabel: `${unitShort} · ${best.driver.name}`,
        driverName: best.driver.name,
        driverId: best.driver.id,
        returnableNotice: getNoticeForCategories(grp.categories),
        items: grp.items,
        totalAmount: grp.totalAmount,
        estimatedWeightKg: Math.round(grp.weightKg),
        isUnassigned: false,
      };
    }

    const fallbackReason =
      evaluations[0]?.reason || 'Unidades ocupadas — se asignará en la siguiente salida';
    return {
      category: primaryCat,
      categoriesIncluded: grp.categories,
      truckLabel: 'Siguiente unidad disponible',
      driverName: '',
      returnableNotice: getNoticeForCategories(grp.categories),
      items: grp.items,
      totalAmount: grp.totalAmount,
      estimatedWeightKg: Math.round(grp.weightKg),
      isUnassigned: true,
      splitReason: fallbackReason,
    };
  });
};
