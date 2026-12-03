import React, { useMemo, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  StatusBar,
  Share,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { RootStackParamList } from '../navigation/RootNavigator';
import { useAuth } from '../context/AuthContext';
import { useOrders } from '../context/OrderContext';
import { useProducts } from '../context/ProductContext';
import { COLORS, RADIUS } from '../utils/constants';
import { formatCurrency } from '../utils/formatters';
import { Header } from '../components/common/Header';
import { CustomButton } from '../components/common/CustomButton';
import { FloatingBottomDock } from '../components/common/FloatingBottomDock';
import { QuickStreetSaleModal } from '../presentation/components/QuickStreetSaleModal';
import {
  calculateActiveTruckPayloadKg,
  getDriverAllowedCategories,
} from '../domain/services/dispatchEngine';
import {
  TruckShiftInventory,
  truckInventoryService,
} from '../infrastructure/services/truckInventoryService';
import { hapticImpact, hapticNotification, hapticSelection } from '../utils/haptics';

type Props = NativeStackScreenProps<
  RootStackParamList,
  'RouteSummaryModalOrScreen'
>;

export const RouteSummaryModalOrScreen: React.FC<Props> = ({ navigation }) => {
  const { user } = useAuth();
  const { orders, addOrder, getOrdersForUser, getStatisticsForUser } = useOrders();
  const { products } = useProducts();

  const isDistributor = user?.role === 'DISTRIBUTOR';
  const [shiftInventory, setShiftInventory] = useState<TruckShiftInventory | null>(null);
  const [isStockModalVisible, setIsStockModalVisible] = useState(false);
  const [draftStock, setDraftStock] = useState<Record<string, number>>({});
  const [isStreetSaleOpen, setIsStreetSaleOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (user?.id) {
        truckInventoryService.loadInventory(user.id).then(setShiftInventory).catch(() => {});
      }
    }, [user?.id])
  );

  // Productos aplicables a esta unidad (todos para Admin, rubros habilitados para Distribuidor)
  const truckEligibleProducts = useMemo(() => {
    if (!user || !isDistributor) return products;
    const allowed = getDriverAllowedCategories(user);
    const filtered = products.filter((p) => allowed.includes(p.category));
    return filtered.length > 0 ? filtered : products;
  }, [products, user, isDistributor]);

  const vehicleMaxKg = user?.maxWeightKg && user.maxWeightKg > 0 ? user.maxWeightKg : 800;

  // Órdenes dinámicas del usuario según su rol y rubro (100% coherentes)
  const manifestOrders = useMemo(() => {
    return getOrdersForUser(user);
  }, [getOrdersForUser, user, orders]);

  // Estadísticas operativas calculadas dinámicamente
  const userStats = useMemo(() => {
    return getStatisticsForUser(user);
  }, [getStatisticsForUser, user, orders]);

  // Group active orders by district
  const districtStops = useMemo(() => {
    const counts: Record<string, { total: number; pending: number }> = {};
    manifestOrders.forEach((o) => {
      if (!counts[o.district]) {
        counts[o.district] = { total: 0, pending: 0 };
      }
      counts[o.district].total += 1;
      if (o.status === 'PENDING' || o.status === 'IN_TRANSIT') {
        counts[o.district].pending += 1;
      }
    });
    return Object.entries(counts).sort((a, b) => b[1].total - a[1].total);
  }, [manifestOrders]);

  // Total de envases retornables devueltos a bordo
  const totalReturnedContainers = useMemo(() => {
    return manifestOrders.reduce((acc, o) => acc + (o.returnedContainers || 0), 0);
  }, [manifestOrders]);

  // Carga activa física en vehículo para este manifiesto
  const manifestRouteLoad = useMemo(() => {
    const itemMap = new Map<
      string,
      { category: any; label: string; totalQuantity: number; unit: string }
    >();

    manifestOrders.forEach((order) => {
      if (order.status === 'PENDING' || order.status === 'IN_TRANSIT') {
        order.items.forEach((item) => {
          const key = item.name.toLowerCase();
          const existing = itemMap.get(key);
          if (existing) {
            existing.totalQuantity += item.quantity;
          } else {
            itemMap.set(key, {
              category: order.category,
              label: item.name,
              totalQuantity: item.quantity,
              unit: item.unit || 'und',
            });
          }
        });
      }
    });

    return Array.from(itemMap.values());
  }, [manifestOrders]);

  // Peso físico REAL que sigue arriba del vehículo (solo PENDING e IN_TRANSIT, excluye ya entregados)
  const estimatedPayloadKg = useMemo(() => {
    return calculateActiveTruckPayloadKg(manifestOrders, products);
  }, [manifestOrders, products]);

  const payloadPercent = Math.min(100, Math.round((estimatedPayloadKg / vehicleMaxKg) * 100));

  const handleOpenStockLoader = () => {
    hapticImpact('light');
    setDraftStock({ ...(shiftInventory?.initialStock || {}) });
    setIsStockModalVisible(true);
  };

  const handleSaveInitialStock = async () => {
    if (!user?.id) return;
    hapticNotification('success');
    const saved = await truckInventoryService.setInitialStock(user.id, draftStock);
    setShiftInventory(saved);
    setIsStockModalVisible(false);
  };

  // Cash and Digital Collections Breakdown
  const financialBreakdown = useMemo(() => {
    let cash = 0;
    let yape = 0;
    let cardOrBank = 0;

    manifestOrders.forEach((o) => {
      if (o.status === 'DELIVERED') {
        if (o.paymentMethod === 'CASH') cash += o.totalAmount;
        else if (o.paymentMethod === 'YAPE_PLIN') yape += o.totalAmount;
        else cardOrBank += o.totalAmount;
      }
    });

    return { cash, yape, cardOrBank };
  }, [manifestOrders]);

  // Share / Export Manifest (cierre diario completo)
  const handleShareManifest = async () => {
    const textLines = [
      '*CIERRE DE CAJA Y HOJA DE RUTA - GESTOR DE RUTAS*',
      `Fecha: ${new Date().toLocaleDateString('es-PE')}`,
      `Total pedidos: ${userStats.totalOrders} | Completados: ${userStats.deliveredOrders} | En ruta: ${userStats.inTransitOrders}`,
      `Efectividad: ${userStats.completedDeliveriesRate}%`,
      '',
      '*DESGLOSE DE COBRANZA:*',
      `• Efectivo: ${formatCurrency(financialBreakdown.cash)}`,
      `• Yape / Plin: ${formatCurrency(financialBreakdown.yape)}`,
      `• POS / Transferencia: ${formatCurrency(financialBreakdown.cardOrBank)}`,
      `• Total recaudado: ${formatCurrency(userStats.totalRevenue)}`,
      `• Por cobrar en calle: ${formatCurrency(userStats.pendingCollection)}`,
      '',
      `*ENVASES RETORNADOS:* ${totalReturnedContainers} unidades`,
      ...(manifestRouteLoad.length > 0
        ? [
            '',
            '*CARGA ACTIVA EN VEHÍCULO:*',
            ...manifestRouteLoad.map(
              (load) => `• ${load.label.split('(')[0]}: ${load.totalQuantity} ${load.unit}`
            ),
          ]
        : []),
    ];

    try {
      await Share.share({
        message: textLines.join('\n'),
        title: 'Cierre de Caja - Gestor de Rutas',
      });
    } catch {
      Alert.alert(
        'Resumen listo',
        'No se pudo abrir el menú para compartir en este dispositivo.'
      );
    }
  };

  const handleCloseShift = () => {
    Alert.alert(
      'Cierre de turno',
      `Entregas completadas: ${userStats.deliveredOrders}\nRecaudación: ${formatCurrency(userStats.totalRevenue)}`,
      [
        { text: 'Seguir en ruta', style: 'cancel' },
        {
          text: 'Confirmar cierre',
          onPress: () => {
            Alert.alert('Turno cerrado', 'Resumen del día registrado correctamente.');
            navigation.navigate(isDistributor ? 'MapRouteScreen' : 'OrderListScreen');
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.surface} />
      <Header
        title={isDistributor ? 'Mi Carga' : 'Liquidación y carga'}
        subtitle={
          isDistributor
            ? user?.specialtyLabel || 'Resumen de jornada'
            : 'Consolidado del día'
        }
        showBackButton={!isDistributor}
        onBackPress={() => navigation.goBack()}
        rightActionIcon="share-social-outline"
        onRightActionPress={handleShareManifest}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Progress Completion Card */}
        <View style={styles.progressCard}>
          <View style={styles.progressHeaderRow}>
            <Text style={styles.progressTitle}>Avance General de Despacho</Text>
            <Text style={styles.progressPercentText}>
              {userStats.completedDeliveriesRate}%
            </Text>
          </View>

          {/* Custom Styled Progress Bar */}
          <View style={styles.progressBarBg}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${Math.min(userStats.completedDeliveriesRate, 100)}%` },
              ]}
            />
          </View>

          <View style={styles.progressStatsRow}>
            <View style={styles.progressStatCol}>
              <Text style={styles.progressStatNum}>
                {userStats.deliveredOrders} / {userStats.totalOrders}
              </Text>
              <Text style={styles.progressStatLabel}>Entregas Concluidas</Text>
            </View>
            <View style={styles.progressStatCol}>
              <Text style={[styles.progressStatNum, { color: COLORS.statusInTransit }]}>
                {userStats.inTransitOrders}
              </Text>
              <Text style={styles.progressStatLabel}>En Tránsito</Text>
            </View>
            <View style={styles.progressStatCol}>
              <Text style={[styles.progressStatNum, { color: COLORS.statusPending }]}>
                {userStats.pendingOrders}
              </Text>
              <Text style={styles.progressStatLabel}>Por Iniciar</Text>
            </View>
          </View>
        </View>

        {/* Physical Truck Load Manifest */}
        <Text style={styles.sectionTitle}>
          Carga Física en Vehículo (Capacidad)
        </Text>
        <View style={styles.loadCard}>
          <Text style={styles.loadSubtitle}>
            Unidades físicas activas en bodega móvil asignadas a la ruta
          </Text>

          <View style={styles.loadGrid}>
            {manifestRouteLoad.map((item, idx) => {
              return (
                <View key={`${item.category}-${idx}`} style={styles.loadBox}>
                  <View
                    style={[
                      styles.loadIconCircle,
                      { backgroundColor: '#EFF6FF' },
                    ]}
                  >
                    <Ionicons
                      name="cube-outline"
                      size={20}
                      color={COLORS.primary}
                    />
                  </View>
                  <Text style={styles.loadQuantity}>{item.totalQuantity}</Text>
                  <Text style={styles.loadUnitText}>{item.unit}</Text>
                  <Text style={styles.loadCategoryLabel} numberOfLines={1}>
                    {item.label}
                  </Text>
                </View>
              );
            })}
          </View>

          {/* Peso activo real vs capacidad del vehículo + envases retornables */}
          <View style={styles.loadSummaryExtraRow}>
            <View style={{ width: '100%', gap: 5 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={styles.weightBadge}>
                  <Ionicons name="scale-outline" size={15} color="#0284C7" />
                  <Text style={styles.weightBadgeText}>
                    A bordo: {estimatedPayloadKg} / {vehicleMaxKg} kg ({payloadPercent}%)
                  </Text>
                </View>
              </View>
              <View style={{ height: 6, backgroundColor: '#E2E8F0', borderRadius: 3, overflow: 'hidden' }}>
                <View
                  style={{
                    width: `${Math.max(3, payloadPercent)}%`,
                    height: '100%',
                    backgroundColor:
                      payloadPercent >= 90 ? '#DC2626' : payloadPercent >= 70 ? '#D97706' : '#059669',
                  }}
                />
              </View>
            </View>

            {totalReturnedContainers > 0 && (
              <View style={styles.returnedBadge}>
                <Ionicons name="repeat-outline" size={15} color="#059669" />
                <Text style={styles.returnedBadgeText}>
                  {totalReturnedContainers} envases vacíos recuperados
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* Stock a Bordo del Turno y Venta al Paso (Autoventa) */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>
            Stock a bordo y venta al paso
          </Text>
          <TouchableOpacity
            onPress={handleOpenStockLoader}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              backgroundColor: '#EFF6FF',
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 999,
            }}
          >
            <Ionicons name="add-circle-outline" size={14} color={COLORS.primary} />
            <Text style={{ fontSize: 11.5, fontWeight: '700', color: COLORS.primary }}>
              Cargar stock
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.loadCard}>
          {shiftInventory && truckInventoryService.hasLoadedShiftStock(shiftInventory) ? (
            <View style={{ gap: 8, marginBottom: 12 }}>
              {truckEligibleProducts
                .filter((p) => (shiftInventory.initialStock[p.id] || 0) > 0)
                .map((p) => {
                  const loaded = shiftInventory.initialStock[p.id] || 0;
                  const remaining = truckInventoryService.getRemainingUnits(shiftInventory, p.id);
                  return (
                    <View
                      key={p.id}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        paddingVertical: 6,
                        borderBottomWidth: 1,
                        borderBottomColor: '#F1F5F9',
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: COLORS.textPrimary }}>
                          {p.name}
                        </Text>
                        <Text style={{ fontSize: 11, color: COLORS.textSecondary }}>
                          Cargaste {loaded} · Vendidos/entregados: {loaded - remaining}
                        </Text>
                      </View>
                      <View
                        style={{
                          backgroundColor: remaining <= 2 ? '#FEE2E2' : '#ECFDF5',
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 999,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: '800',
                            color: remaining <= 2 ? '#B91C1C' : '#047857',
                          }}
                        >
                          {remaining} libres
                        </Text>
                      </View>
                    </View>
                  );
                })}
            </View>
          ) : (
            <Text style={{ fontSize: 12, color: COLORS.textSecondary, marginBottom: 12 }}>
              Carga con cuántas unidades sales hoy para saber al instante cuánto te queda libre cuando te llamen clientes.
            </Text>
          )}

          {shiftInventory && shiftInventory.streetSalesCount > 0 && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#FFFBEB',
                borderWidth: 1,
                borderColor: '#FDE68A',
                borderRadius: RADIUS.sm,
                paddingHorizontal: 10,
                paddingVertical: 8,
                marginBottom: 12,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#92400E' }}>
                Ventas al paso hoy: {shiftInventory.streetSalesCount}
              </Text>
              <Text style={{ fontSize: 12.5, fontWeight: '900', color: '#B45309' }}>
                {formatCurrency(shiftInventory.streetSalesTotal)}
              </Text>
            </View>
          )}

          <TouchableOpacity
            style={{
              backgroundColor: '#D97706',
              borderRadius: RADIUS.md,
              paddingVertical: 11,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
            }}
            onPress={() => {
              hapticImpact('medium');
              setIsStreetSaleOpen(true);
            }}
            activeOpacity={0.85}
          >
            <Ionicons name="flash" size={16} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' }}>
              Registrar venta al paso
            </Text>
          </TouchableOpacity>
        </View>

        {/* Geographical Route Breakdown by District */}
        <Text style={styles.sectionTitle}>Paradas por Distrito / Zona</Text>
        <View style={styles.districtCard}>
          {districtStops.map(([distName, counts], idx) => (
            <View key={distName} style={styles.districtRow}>
              <View style={styles.districtInfoLeft}>
                <View style={styles.districtIndexBadge}>
                  <Text style={styles.districtIndexText}>{idx + 1}</Text>
                </View>
                <Text style={styles.districtName}>{distName}</Text>
              </View>

              <View style={styles.districtCountsRight}>
                <View style={styles.totalStopsPill}>
                  <Text style={styles.totalStopsText}>
                    {counts.total} {counts.total === 1 ? 'parada' : 'paradas'}
                  </Text>
                </View>
                {counts.pending > 0 && (
                  <View style={styles.pendingStopsPill}>
                    <Text style={styles.pendingStopsText}>
                      {counts.pending} activa
                    </Text>
                  </View>
                )}
              </View>
            </View>
          ))}
        </View>

        {/* Financial Reconciliation & Arqueo */}
        <Text style={styles.sectionTitle}>Arqueo y Liquidación Económica</Text>
        <View style={styles.financialCard}>
          <View style={styles.finRow}>
            <View style={styles.finLeft}>
              <Ionicons name="cash-outline" size={18} color={COLORS.success} />
              <Text style={styles.finLabel}>Efectivo Recaudado</Text>
            </View>
            <Text style={styles.finAmount}>
              {formatCurrency(financialBreakdown.cash)}
            </Text>
          </View>

          <View style={styles.finDivider} />

          <View style={styles.finRow}>
            <View style={styles.finLeft}>
              <Ionicons
                name="phone-portrait-outline"
                size={18}
                color={COLORS.primary}
              />
              <Text style={styles.finLabel}>Digital (Yape / Plin)</Text>
            </View>
            <Text style={styles.finAmount}>
              {formatCurrency(financialBreakdown.yape)}
            </Text>
          </View>

          <View style={styles.finDivider} />

          <View style={styles.finRow}>
            <View style={styles.finLeft}>
              <Ionicons name="card-outline" size={18} color={COLORS.accent} />
              <Text style={styles.finLabel}>POS / Transferencias Bancarias</Text>
            </View>
            <Text style={styles.finAmount}>
              {formatCurrency(financialBreakdown.cardOrBank)}
            </Text>
          </View>

          <View style={[styles.finDivider, { height: 1.5, backgroundColor: COLORS.border }]} />

          <View style={styles.finTotalRow}>
            <View>
              <Text style={styles.finTotalLabel}>Total Cobrado en Turno</Text>
              <Text style={styles.finPendingNotice}>
                Pendiente por liquidar: {formatCurrency(userStats.pendingCollection)}
              </Text>
            </View>
            <Text style={styles.finTotalValue}>
              {formatCurrency(userStats.totalRevenue)}
            </Text>
          </View>
        </View>

        {/* Action Controls */}
        <View style={styles.actionsContainer}>
          <CustomButton
            title="Compartir cierre de caja"
            icon="share-social-outline"
            size="md"
            variant="outline"
            onPress={handleShareManifest}
            fullWidth
          />
          <CustomButton
            title="Cerrar Turno"
            icon="flag-outline"
            size="lg"
            variant="secondary"
            onPress={handleCloseShift}
            style={{ marginTop: 10 }}
            fullWidth
          />
        </View>
      </ScrollView>

      {/* Modal: Cargar stock inicial del turno en el vehículo */}
      <Modal
        visible={isStockModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setIsStockModalVisible(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            justifyContent: 'flex-end',
          }}
        >
          <View
            style={{
              backgroundColor: COLORS.surface,
              borderTopLeftRadius: RADIUS.xl,
              borderTopRightRadius: RADIUS.xl,
              padding: 18,
              maxHeight: '82%',
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <View>
                <Text style={{ fontSize: 16, fontWeight: '800', color: COLORS.textPrimary }}>
                  Carga inicial del turno
                </Text>
                <Text style={{ fontSize: 11.5, color: COLORS.textSecondary }}>
                  Indica cuántas unidades subiste al vehículo hoy
                </Text>
              </View>
              <TouchableOpacity onPress={() => setIsStockModalVisible(false)}>
                <Ionicons name="close-circle" size={24} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 340 }}>
              {truckEligibleProducts.map((prod) => {
                const qty = draftStock[prod.id] || 0;
                return (
                  <View
                    key={prod.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingVertical: 10,
                      borderBottomWidth: 1,
                      borderBottomColor: '#F1F5F9',
                    }}
                  >
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: COLORS.textPrimary }}>
                        {prod.name}
                      </Text>
                      <Text style={{ fontSize: 11, color: COLORS.textSecondary }}>
                        {prod.unit} {prod.weightKg ? `· ${prod.weightKg} kg` : ''}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <TouchableOpacity
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 8,
                          backgroundColor: '#F1F5F9',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        onPress={() => {
                          hapticSelection();
                          setDraftStock((prev) => ({
                            ...prev,
                            [prod.id]: Math.max(0, (prev[prod.id] || 0) - 1),
                          }));
                        }}
                      >
                        <Ionicons name="remove" size={16} color={COLORS.textPrimary} />
                      </TouchableOpacity>
                      <Text
                        style={{
                          minWidth: 28,
                          textAlign: 'center',
                          fontSize: 14,
                          fontWeight: '800',
                          color: COLORS.textPrimary,
                        }}
                      >
                        {qty}
                      </Text>
                      <TouchableOpacity
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 8,
                          backgroundColor: '#EFF6FF',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        onPress={() => {
                          hapticSelection();
                          setDraftStock((prev) => ({
                            ...prev,
                            [prod.id]: (prev[prod.id] || 0) + 1,
                          }));
                        }}
                      >
                        <Ionicons name="add" size={16} color={COLORS.primary} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={{
                          paddingHorizontal: 8,
                          height: 30,
                          borderRadius: 8,
                          backgroundColor: '#DBEAFE',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        onPress={() => {
                          hapticImpact('light');
                          setDraftStock((prev) => ({
                            ...prev,
                            [prod.id]: (prev[prod.id] || 0) + 5,
                          }));
                        }}
                      >
                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: COLORS.primary }}>
                          +5
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </ScrollView>

            <TouchableOpacity
              style={{
                marginTop: 14,
                backgroundColor: COLORS.primary,
                borderRadius: RADIUS.md,
                paddingVertical: 13,
                alignItems: 'center',
              }}
              onPress={handleSaveInitialStock}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>
                Guardar carga del turno
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal: Venta al paso rápida */}
      <QuickStreetSaleModal
        visible={isStreetSaleOpen}
        user={user}
        products={products}
        inventory={shiftInventory}
        onClose={() => setIsStreetSaleOpen(false)}
        onSaleRecorded={(createdOrder, updatedInv) => {
          addOrder(createdOrder);
          setShiftInventory(updatedInv);
          setIsStreetSaleOpen(false);
          Alert.alert(
            'Venta al paso registrada',
            `${createdOrder.items[0]?.quantity}x ${createdOrder.items[0]?.name} · ${formatCurrency(
              createdOrder.totalAmount
            )} sumado al arqueo del día.`
          );
        }}
      />

      {/* Dock inferior solo cuando es pestaña principal del Distribuidor */}
      {isDistributor && (
        <FloatingBottomDock activeTab="MANIFEST" navigation={navigation} />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 115,
  },
  progressCard: {
    backgroundColor: COLORS.secondary,
    borderRadius: 18,
    padding: 18,
    marginBottom: 20,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
  },
  progressHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  progressTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textInverse,
  },
  progressPercentText: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.accent,
  },
  progressBarBg: {
    height: 10,
    backgroundColor: '#334155',
    borderRadius: 5,
    overflow: 'hidden',
    marginBottom: 16,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: COLORS.success,
    borderRadius: 5,
  },
  progressStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  progressStatCol: {
    alignItems: 'center',
    flex: 1,
  },
  progressStatNum: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textInverse,
  },
  progressStatLabel: {
    fontSize: 10,
    color: '#94A3B8',
    fontWeight: '600',
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.secondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  loadCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 20,
    elevation: 2,
    shadowColor: COLORS.cardShadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
  },
  loadSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 14,
  },
  loadGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  loadBox: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 12,
    alignItems: 'center',
  },
  loadIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  loadQuantity: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  loadUnitText: {
    fontSize: 10,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  loadCategoryLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textMuted,
    marginTop: 2,
  },
  districtCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 20,
    elevation: 2,
    shadowColor: COLORS.cardShadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
  },
  districtRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  districtInfoLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  districtIndexBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  districtIndexText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  districtName: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  districtCountsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  totalStopsPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  totalStopsText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  pendingStopsPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  pendingStopsText: {
    fontSize: 11,
    color: COLORS.primary,
    fontWeight: '700',
  },
  financialCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 20,
    elevation: 2,
    shadowColor: COLORS.cardShadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
  },
  finRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  finLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  finLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  finAmount: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  finDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 6,
  },
  finTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
  },
  finTotalLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  finPendingNotice: {
    fontSize: 11,
    color: COLORS.statusPending,
    fontWeight: '600',
    marginTop: 2,
  },
  finTotalValue: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.success,
  },
  actionsContainer: {
    marginTop: 4,
  },
  loadSummaryExtraRow: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 6,
  },
  weightBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 6,
  },
  weightBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
  },
  returnedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 6,
  },
  returnedBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#059669',
  },
});
