import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Product } from '../../domain/models/Product';
import { PaymentMethod, ProductCategory } from '../../domain/models/Order';
import { User } from '../../domain/models/User';
import { COLORS, RADIUS, SPACING } from '../../utils/constants';
import { formatCurrency } from '../../utils/formatters';
import { hapticImpact, hapticSelection } from '../../utils/haptics';
import { EvidencePickerCard } from './EvidencePickerCard';

export interface CartCategoryGroup {
  category: ProductCategory;
  truckLabel: string;
  driverName: string;
  returnableNotice?: string;
  items: Array<{ product: Product; quantity: number; subtotal: number }>;
  totalAmount: number;
  estimatedWeightKg?: number;
  isUnassigned?: boolean;
  splitReason?: string;
}

export interface ClientCartModalProps {
  visible: boolean;
  user: User | null;
  totalCartItems: number;
  totalCartAmount: number;
  cartGroupedByCategory: CartCategoryGroup[];
  suggestedComplements: Product[];
  cartPaymentMethod: PaymentMethod;
  cartCashGiven: string;
  quickCashDenominations: number[];
  estimatedCartChange: number;
  cartEvidenceUri?: string;
  orderNotes: string;
  onClose: () => void;
  onUpdateQuantity: (productId: string, delta: number) => void;
  onAddComplement: (productId: string) => void;
  onOpenMapPicker: () => void;
  onChangePaymentMethod: (method: PaymentMethod) => void;
  onChangeCashGiven: (val: string) => void;
  onChangeEvidenceUri: (uri: string | undefined) => void;
  onChangeOrderNotes: (text: string) => void;
  onConfirmOrder: () => void;
}

export const ClientCartModal: React.FC<ClientCartModalProps> = ({
  visible,
  user,
  totalCartItems,
  totalCartAmount,
  cartGroupedByCategory,
  suggestedComplements,
  cartPaymentMethod,
  cartCashGiven,
  quickCashDenominations,
  estimatedCartChange,
  cartEvidenceUri,
  orderNotes,
  onClose,
  onUpdateQuantity,
  onAddComplement,
  onOpenMapPicker,
  onChangePaymentMethod,
  onChangeCashGiven,
  onChangeEvidenceUri,
  onChangeOrderNotes,
  onConfirmOrder,
}) => {
  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.cartModalCard}>
          <View style={styles.modalHeaderRow}>
            <View>
              <Text style={styles.modalTitle}>Tu Carrito de Pedido</Text>
              <Text style={styles.modalSubtitle}>
                {totalCartItems} {totalCartItems === 1 ? 'artículo' : 'artículos'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close-circle" size={24} color={COLORS.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 410 }}>
            {cartGroupedByCategory.length > 1 && (
              <View style={styles.multiVehicleBanner}>
                <Ionicons name="layers" size={16} color={COLORS.primary} />
                <Text style={styles.multiVehicleBannerText}>
                  Se despachará en {cartGroupedByCategory.length} vehículos separados según rubro.
                </Text>
              </View>
            )}

            {/* Artículos agrupados por vehículo */}
            <View style={{ gap: 12 }}>
              {cartGroupedByCategory.map((group) => (
                <View key={group.category} style={styles.groupCard}>
                  <View style={styles.groupHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Ionicons name="car-sport" size={14} color={COLORS.primary} />
                      <Text style={styles.groupTruck}>{group.truckLabel}</Text>
                    </View>
                    <Text style={styles.groupSubtotal}>
                      {formatCurrency(group.totalAmount)}
                    </Text>
                  </View>

                  {group.isUnassigned && group.splitReason && (
                    <View style={[styles.returnablePill, { backgroundColor: '#FEF2F2' }]}>
                      <Ionicons name="time-outline" size={12} color="#B91C1C" />
                      <Text style={[styles.returnablePillText, { color: '#991B1B' }]}>
                        {group.splitReason}
                      </Text>
                    </View>
                  )}

                  {group.returnableNotice && (
                    <View style={styles.returnablePill}>
                      <Ionicons name="information-circle" size={12} color="#B45309" />
                      <Text style={styles.returnablePillText}>
                        {group.returnableNotice}
                      </Text>
                    </View>
                  )}

                  <View style={{ gap: 8, marginTop: 4 }}>
                    {group.items.map(({ product, quantity, subtotal }) => (
                      <View key={product.id} style={styles.itemRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.itemName}>{product.name}</Text>
                          <Text style={styles.itemUnit}>
                            {formatCurrency(product.price)} x {product.unit || 'und'}
                          </Text>
                        </View>

                        <View style={styles.stepper}>
                          <TouchableOpacity
                            style={styles.stepperBtn}
                            onPress={() => onUpdateQuantity(product.id, -1)}
                          >
                            <Ionicons name="remove" size={14} color={COLORS.textPrimary} />
                          </TouchableOpacity>
                          <Text style={styles.stepperValue}>{quantity}</Text>
                          <TouchableOpacity
                            style={styles.stepperBtn}
                            onPress={() => onUpdateQuantity(product.id, 1)}
                          >
                            <Ionicons name="add" size={14} color={COLORS.textPrimary} />
                          </TouchableOpacity>
                        </View>

                        <Text style={styles.itemSubtotal}>{formatCurrency(subtotal)}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </View>

            {/* Sugerencia de complemento para aumentar el ticket promedio */}
            {suggestedComplements.length > 0 && (
              <View style={styles.complementBox}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 8 }}>
                  <Ionicons name="sparkles" size={14} color={COLORS.primary} />
                  <Text style={styles.complementTitle}>¿Deseas agregar algo más?</Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {suggestedComplements.map((comp) => (
                    <TouchableOpacity
                      key={comp.id}
                      style={styles.complementChip}
                      onPress={() => {
                        hapticImpact('light');
                        onAddComplement(comp.id);
                      }}
                      activeOpacity={0.85}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.complementName} numberOfLines={1}>
                          {comp.name}
                        </Text>
                        <Text style={styles.complementPrice}>
                          +{formatCurrency(comp.price)}
                        </Text>
                      </View>
                      <Ionicons name="add-circle" size={20} color={COLORS.primary} />
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            {/* Dirección y PIN */}
            <View style={styles.addressCard}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={styles.addressTitle}>Dirección de reparto</Text>
                <TouchableOpacity onPress={onOpenMapPicker}>
                  <Text style={styles.changeGpsLink}>
                    {user?.hasConfirmedPin ? 'Ajustar PIN' : 'Ubicar puerta'}
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 }}>
                <Ionicons name="location" size={14} color={COLORS.primary} />
                <Text style={styles.addressText}>
                  {user?.deliveryAddress || 'Tacna Centro'}
                </Text>
              </View>
              {user?.addressReference ? (
                <Text style={styles.addressRef}>Ref: {user.addressReference}</Text>
              ) : null}

              {!user?.hasConfirmedPin && (
                <TouchableOpacity
                  style={styles.approxPinBanner}
                  onPress={onOpenMapPicker}
                  activeOpacity={0.8}
                >
                  <Ionicons name="locate-outline" size={14} color="#B45309" />
                  <Text style={styles.approxPinText}>
                    Ubicación aproximada · Toca para marcar tu puerta exacta
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Forma de pago */}
            <View style={styles.paymentSection}>
              <Text style={styles.paymentLabel}>Forma de pago</Text>
              <View style={styles.paymentOptionsRow}>
                <TouchableOpacity
                  style={[
                    styles.paymentOptionBtn,
                    cartPaymentMethod === 'CASH' && styles.paymentOptionActive,
                  ]}
                  onPress={() => onChangePaymentMethod('CASH')}
                >
                  <Ionicons
                    name="cash-outline"
                    size={18}
                    color={cartPaymentMethod === 'CASH' ? COLORS.primary : COLORS.textSecondary}
                  />
                  <Text
                    style={[
                      styles.paymentOptionText,
                      cartPaymentMethod === 'CASH' && styles.paymentOptionTextActive,
                    ]}
                  >
                    Efectivo
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.paymentOptionBtn,
                    cartPaymentMethod === 'YAPE_PLIN' && styles.paymentOptionActive,
                  ]}
                  onPress={() => onChangePaymentMethod('YAPE_PLIN')}
                >
                  <Ionicons
                    name="phone-portrait-outline"
                    size={18}
                    color={cartPaymentMethod === 'YAPE_PLIN' ? COLORS.primary : COLORS.textSecondary}
                  />
                  <Text
                    style={[
                      styles.paymentOptionText,
                      cartPaymentMethod === 'YAPE_PLIN' && styles.paymentOptionTextActive,
                    ]}
                  >
                    Yape / Plin
                  </Text>
                </TouchableOpacity>
              </View>

              {cartPaymentMethod === 'CASH' && (
                <View style={{ marginTop: 10 }}>
                  <Text style={styles.paymentSubLabel}>
                    ¿Con cuánto pagarás? (opcional para llevar vuelto):
                  </Text>
                  <View style={styles.cashQuickChipsRow}>
                    <TouchableOpacity
                      style={[
                        styles.cashQuickChip,
                        cartCashGiven === 'EXACT' && styles.cashQuickChipActive,
                      ]}
                      onPress={() => {
                        hapticSelection();
                        onChangeCashGiven(cartCashGiven === 'EXACT' ? '' : 'EXACT');
                      }}
                    >
                      <Text
                        style={[
                          styles.cashQuickChipText,
                          cartCashGiven === 'EXACT' && styles.cashQuickChipTextActive,
                        ]}
                      >
                        Exacto ({formatCurrency(totalCartAmount)})
                      </Text>
                    </TouchableOpacity>

                    {quickCashDenominations.map((denomination) => (
                      <TouchableOpacity
                        key={denomination}
                        style={[
                          styles.cashQuickChip,
                          cartCashGiven === String(denomination) && styles.cashQuickChipActive,
                        ]}
                        onPress={() => {
                          hapticSelection();
                          onChangeCashGiven(
                            cartCashGiven === String(denomination) ? '' : String(denomination)
                          );
                        }}
                      >
                        <Text
                          style={[
                            styles.cashQuickChipText,
                            cartCashGiven === String(denomination) &&
                              styles.cashQuickChipTextActive,
                          ]}
                        >
                          S/ {denomination}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  {estimatedCartChange > 0 && (
                    <View style={styles.changeBox}>
                      <Ionicons name="checkmark-circle" size={15} color="#059669" />
                      <Text style={styles.changeBoxText}>
                        Tu vuelto será: {formatCurrency(estimatedCartChange)}
                      </Text>
                    </View>
                  )}
                </View>
              )}

              {cartPaymentMethod === 'YAPE_PLIN' && (
                <EvidencePickerCard
                  localUri={cartEvidenceUri}
                  onImageSelected={(uri) => onChangeEvidenceUri(uri)}
                  onImageRemoved={() => onChangeEvidenceUri(undefined)}
                  title="Comprobante Yape / Plin (opcional)"
                  subtitle="También puedes subirlo después desde Mis Pedidos"
                />
              )}
            </View>

            {/* Notas */}
            <View style={{ marginVertical: 8 }}>
              <Text style={styles.paymentLabel}>Notas para el repartidor (opcional)</Text>
              <TextInput
                style={styles.notesInput}
                value={orderNotes}
                onChangeText={onChangeOrderNotes}
                placeholder="Tocar timbre o portón negro"
                placeholderTextColor={COLORS.textMuted}
                maxLength={200}
              />
            </View>
          </ScrollView>

          <View style={styles.totalRow}>
            <Text style={styles.totalRowLabel}>Total a pagar</Text>
            <Text style={styles.totalRowValue}>{formatCurrency(totalCartAmount)}</Text>
          </View>

          <TouchableOpacity
            style={styles.confirmBtn}
            onPress={onConfirmOrder}
            activeOpacity={0.88}
          >
            <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
            <Text style={styles.confirmBtnText}>Confirmar pedido</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  cartModalCard: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.lg,
    maxHeight: '90%',
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  modalSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  multiVehicleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: RADIUS.sm,
    padding: 10,
    marginBottom: 10,
  },
  multiVehicleBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  groupCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.md,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  groupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  groupTruck: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  groupSubtotal: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primary,
  },
  returnablePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFBEB',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    marginBottom: 6,
  },
  returnablePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#92400E',
    flex: 1,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  itemName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  itemUnit: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  stepperBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  stepperValue: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textPrimary,
    minWidth: 18,
    textAlign: 'center',
  },
  itemSubtotal: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textPrimary,
    minWidth: 58,
    textAlign: 'right',
  },
  complementBox: {
    marginTop: 12,
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: RADIUS.md,
    padding: 10,
  },
  complementTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0369A1',
  },
  complementChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 9,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#E0F2FE',
  },
  complementName: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  complementPrice: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primary,
  },
  addressCard: {
    marginTop: 12,
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.md,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  addressTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  changeGpsLink: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  addressText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flex: 1,
  },
  addressRef: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 3,
  },
  approxPinBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 8,
  },
  approxPinText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#92400E',
    flex: 1,
  },
  paymentSection: {
    marginTop: 12,
  },
  paymentLabel: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  paymentSubLabel: {
    fontSize: 11.5,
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
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  paymentOptionActive: {
    backgroundColor: '#EFF6FF',
    borderColor: COLORS.primary,
  },
  paymentOptionText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  paymentOptionTextActive: {
    color: COLORS.primary,
  },
  cashQuickChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  cashQuickChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cashQuickChipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: COLORS.primary,
  },
  cashQuickChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  cashQuickChipTextActive: {
    color: COLORS.primary,
  },
  changeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
  },
  changeBoxText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#065F46',
  },
  notesInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  totalRowLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  totalRowValue: {
    fontSize: 20,
    fontWeight: '900',
    color: COLORS.textPrimary,
  },
  confirmBtn: {
    marginTop: 12,
    backgroundColor: COLORS.primary,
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
