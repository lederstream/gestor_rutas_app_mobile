import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Product } from '../../domain/models/Product';
import { Order, PaymentMethod } from '../../domain/models/Order';
import { User } from '../../domain/models/User';
import {
  TruckShiftInventory,
  truckInventoryService,
} from '../../infrastructure/services/truckInventoryService';
import { getDriverAllowedCategories } from '../../domain/services/dispatchEngine';
import { COLORS, RADIUS, SPACING } from '../../utils/constants';
import { formatCurrency } from '../../utils/formatters';
import { hapticImpact, hapticNotification, hapticSelection } from '../../utils/haptics';

export interface QuickStreetSaleModalProps {
  visible: boolean;
  user: User | null;
  products: Product[];
  inventory: TruckShiftInventory | null;
  currentCoords?: { latitude: number; longitude: number };
  onClose: () => void;
  onSaleRecorded: (createdOrder: Order, updatedInventory: TruckShiftInventory) => void;
}

export const QuickStreetSaleModal: React.FC<QuickStreetSaleModalProps> = ({
  visible,
  user,
  products,
  inventory,
  currentCoords,
  onClose,
  onSaleRecorded,
}) => {
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState<number>(1);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [returnedEmpty, setReturnedEmpty] = useState<boolean>(true);
  const [customerLabel, setCustomerLabel] = useState<string>('');

  // Mostrar solo productos compatibles con el vehículo si es repartidor (todos si es Admin)
  const eligibleProducts = useMemo(() => {
    if (!user || user.role === 'ADMIN') return products;
    const allowed = getDriverAllowedCategories(user);
    const filtered = products.filter((p) => allowed.includes(p.category));
    return filtered.length > 0 ? filtered : products;
  }, [products, user]);

  const selectedProduct = useMemo(() => {
    if (selectedProductId) {
      return eligibleProducts.find((p) => p.id === selectedProductId) || eligibleProducts[0];
    }
    return eligibleProducts[0] || null;
  }, [eligibleProducts, selectedProductId]);

  const totalAmount = selectedProduct ? selectedProduct.price * quantity : 0;
  const isReturnable = Boolean(
    selectedProduct?.isReturnable ||
      selectedProduct?.name.toLowerCase().includes('20l') ||
      selectedProduct?.category === 'GAS'
  );

  const hasLoadedStock = inventory ? truckInventoryService.hasLoadedShiftStock(inventory) : false;
  const remainingForSelected =
    selectedProduct && inventory
      ? truckInventoryService.getRemainingUnits(inventory, selectedProduct.id)
      : null;

  const handleConfirmStreetSale = async () => {
    if (!selectedProduct || !user) return;

    if (hasLoadedStock && remainingForSelected !== null && quantity > remainingForSelected) {
      Alert.alert(
        'Stock insuficiente a bordo',
        `Solo te quedan ${remainingForSelected} unidades de "${selectedProduct.name}" en el vehículo. Ajusta tu carga inicial si recargaste en planta.`
      );
      return;
    }

    hapticNotification('success');
    const nowIso = new Date().toISOString();
    const saleCode = `PASO-${Math.floor(1000 + Math.random() * 9000)}`;
    const emptiesCount = isReturnable && returnedEmpty ? quantity : 0;

    const newOrder: Order = {
      id: `ord-street-${Date.now()}`,
      orderCode: saleCode,
      userId: user.id,
      customerName: customerLabel.trim() || 'Venta al paso',
      customerPhone: '',
      deliveryAddress: 'Venta directa en ruta',
      district: user.district || 'Tacna (Cercado)',
      category: selectedProduct.category,
      items: [
        {
          id: `item-street-${Date.now()}`,
          name: selectedProduct.name,
          quantity,
          unitPrice: selectedProduct.price,
          unit: selectedProduct.unit,
        },
      ],
      totalAmount,
      paymentMethod,
      paymentStatus: 'PAID',
      priority: 'NORMAL',
      status: 'DELIVERED',
      driverAssigned: user.name,
      latitude: currentCoords?.latitude,
      longitude: currentCoords?.longitude,
      deliveredContainers: isReturnable ? quantity : undefined,
      returnedContainers: emptiesCount,
      notes: 'Autoventa registrada al paso en recorrido',
      createdAt: nowIso,
      updatedAt: nowIso,
      deliveredAt: nowIso,
    };

    const updatedInv = await truckInventoryService.recordSaleOrDelivery({
      driverKey: user.id,
      items: newOrder.items,
      catalog: products,
      isStreetSale: true,
      totalAmount,
      returnedEmpties: emptiesCount,
    });

    // Reset rápido para la siguiente venta
    setQuantity(1);
    setCustomerLabel('');
    setReturnedEmpty(true);
    onSaleRecorded(newOrder, updatedInv);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={styles.iconBadge}>
                <Ionicons name="flash" size={18} color="#D97706" />
              </View>
              <View>
                <Text style={styles.title}>Venta al paso</Text>
                <Text style={styles.subtitle}>Registro rápido sin pedido previo</Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close-circle" size={24} color={COLORS.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 400 }}>
            <Text style={styles.label}>1. Producto vendido</Text>
            <View style={styles.productGrid}>
              {eligibleProducts.map((p) => {
                const isSel = selectedProduct?.id === p.id;
                const rem =
                  hasLoadedStock && inventory
                    ? truckInventoryService.getRemainingUnits(inventory, p.id)
                    : null;
                return (
                  <TouchableOpacity
                    key={p.id}
                    style={[styles.productChip, isSel && styles.productChipActive]}
                    onPress={() => {
                      hapticSelection();
                      setSelectedProductId(p.id);
                    }}
                    activeOpacity={0.85}
                  >
                    <Text
                      style={[styles.productName, isSel && styles.productNameActive]}
                      numberOfLines={2}
                    >
                      {p.name}
                    </Text>
                    <View style={styles.productMetaRow}>
                      <Text style={[styles.productPrice, isSel && { color: COLORS.primary }]}>
                        {formatCurrency(p.price)}
                      </Text>
                      {rem !== null && (
                        <Text
                          style={[
                            styles.stockPill,
                            rem === 0 && { color: '#DC2626', backgroundColor: '#FEE2E2' },
                          ]}
                        >
                          Stock: {rem}
                        </Text>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Cantidad + Forma de pago */}
            <View style={styles.controlsRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>2. Cantidad</Text>
                <View style={styles.qtyBox}>
                  <TouchableOpacity
                    style={styles.qtyBtn}
                    onPress={() => {
                      hapticSelection();
                      setQuantity((q) => Math.max(1, q - 1));
                    }}
                  >
                    <Ionicons name="remove" size={18} color={COLORS.textPrimary} />
                  </TouchableOpacity>
                  <Text style={styles.qtyVal}>{quantity}</Text>
                  <TouchableOpacity
                    style={styles.qtyBtn}
                    onPress={() => {
                      hapticImpact('light');
                      setQuantity((q) => Math.min(50, q + 1));
                    }}
                  >
                    <Ionicons name="add" size={18} color={COLORS.textPrimary} />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={{ flex: 1.2 }}>
                <Text style={styles.label}>3. Cobro</Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <TouchableOpacity
                    style={[
                      styles.payPill,
                      paymentMethod === 'CASH' && styles.payPillActive,
                    ]}
                    onPress={() => {
                      hapticSelection();
                      setPaymentMethod('CASH');
                    }}
                  >
                    <Ionicons
                      name="cash-outline"
                      size={15}
                      color={paymentMethod === 'CASH' ? COLORS.primary : COLORS.textSecondary}
                    />
                    <Text
                      style={[
                        styles.payPillText,
                        paymentMethod === 'CASH' && styles.payPillTextActive,
                      ]}
                    >
                      Efectivo
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.payPill,
                      paymentMethod === 'YAPE_PLIN' && styles.payPillActive,
                    ]}
                    onPress={() => {
                      hapticSelection();
                      setPaymentMethod('YAPE_PLIN');
                    }}
                  >
                    <Ionicons
                      name="phone-portrait-outline"
                      size={15}
                      color={paymentMethod === 'YAPE_PLIN' ? COLORS.primary : COLORS.textSecondary}
                    />
                    <Text
                      style={[
                        styles.payPillText,
                        paymentMethod === 'YAPE_PLIN' && styles.payPillTextActive,
                      ]}
                    >
                      Yape
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* Envase retornable */}
            {isReturnable && (
              <TouchableOpacity
                style={styles.emptyToggleRow}
                onPress={() => {
                  hapticSelection();
                  setReturnedEmpty((v) => !v);
                }}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={returnedEmpty ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={returnedEmpty ? '#059669' : COLORS.textMuted}
                />
                <Text style={styles.emptyToggleText}>
                  Cliente entregó {quantity} {quantity === 1 ? 'envase vacío' : 'envases vacíos'} a cambio
                </Text>
              </TouchableOpacity>
            )}

            {/* Referencia opcional */}
            <Text style={styles.label}>Referencia / Cliente (opcional)</Text>
            <TextInput
              style={styles.input}
              value={customerLabel}
              onChangeText={setCustomerLabel}
              placeholder="Ej. Bodega esquina / Sr. Juan"
              placeholderTextColor={COLORS.textMuted}
              maxLength={60}
            />
          </ScrollView>

          <TouchableOpacity
            style={styles.confirmBtn}
            onPress={handleConfirmStreetSale}
            activeOpacity={0.88}
          >
            <Ionicons name="checkmark-circle" size={19} color="#FFFFFF" />
            <Text style={styles.confirmBtnText}>
              Registrar venta · {formatCurrency(totalAmount)}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  card: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.lg,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  subtitle: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
  },
  label: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textSecondary,
    marginBottom: 6,
    marginTop: 8,
  },
  productGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  productChip: {
    width: '48.5%',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: RADIUS.md,
    padding: 10,
    justifyContent: 'space-between',
  },
  productChipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: COLORS.primary,
  },
  productName: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  productNameActive: {
    color: COLORS.primary,
  },
  productMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  productPrice: {
    fontSize: 12.5,
    fontWeight: '900',
    color: COLORS.textPrimary,
  },
  stockPill: {
    fontSize: 10,
    fontWeight: '700',
    color: '#065F46',
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  controlsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  qtyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: RADIUS.md,
    height: 42,
    paddingHorizontal: 6,
  },
  qtyBtn: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.sm,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  qtyVal: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.textPrimary,
  },
  payPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 42,
    borderRadius: RADIUS.md,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  payPillActive: {
    backgroundColor: '#EFF6FF',
    borderColor: COLORS.primary,
  },
  payPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  payPillTextActive: {
    color: COLORS.primary,
  },
  emptyToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    padding: 10,
    borderRadius: RADIUS.md,
  },
  emptyToggleText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#065F46',
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  confirmBtn: {
    marginTop: 14,
    backgroundColor: '#059669',
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
