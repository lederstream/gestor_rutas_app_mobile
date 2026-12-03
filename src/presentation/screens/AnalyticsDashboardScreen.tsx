import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { RootStackParamList } from '../navigation/RootNavigator';
import { useOrders } from '../context/OrderContext';
import { useCustomers } from '../context/CustomerContext';
import { useProducts } from '../context/ProductContext';
import { Header } from '../../components/common/Header';
import { COLORS, RADIUS, SPACING } from '../../utils/constants';
import { formatCurrency } from '../../utils/formatters';
import { hapticImpact, hapticSelection } from '../../utils/haptics';
import {
  AnalyticsEvent,
  SimulationDataset,
  CustomerPersonaType,
} from '../../domain/models/Analytics';
import { analyticsService } from '../../infrastructure/services/analyticsService';
import {
  computeBehavioralReport,
  generate100ClientSimulation,
} from '../../infrastructure/services/behaviorSimulatorService';

type Props = NativeStackScreenProps<RootStackParamList, 'AnalyticsDashboardScreen'>;
type DashboardTab = 'OVERVIEW' | 'TIMING' | 'PRODUCTS' | 'CLIENTS';

export const AnalyticsDashboardScreen: React.FC<Props> = ({ navigation }) => {
  const { orders } = useOrders();
  const { customers } = useCustomers();
  const { products } = useProducts();

  const [mode, setMode] = useState<'SIMULATED' | 'REAL'>('SIMULATED');
  const [activeTab, setActiveTab] = useState<DashboardTab>('OVERVIEW');
  const [isLoading, setIsLoading] = useState(true);
  const [simulation, setSimulation] = useState<SimulationDataset | null>(null);
  const [realEvents, setRealEvents] = useState<AnalyticsEvent[]>([]);
  const [selectedPersonaFilter, setSelectedPersonaFilter] = useState<
    CustomerPersonaType | 'ALL'
  >('ALL');

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [savedSim, events] = await Promise.all([
        analyticsService.loadSimulationDataset(),
        analyticsService.getRealEvents(),
      ]);
      setRealEvents(events);

      if (savedSim) {
        setSimulation(savedSim);
      } else {
        const fresh = generate100ClientSimulation(products);
        await analyticsService.saveSimulationDataset(fresh);
        setSimulation(fresh);
      }
    } finally {
      setIsLoading(false);
    }
  }, [products]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRegenerateSimulation = async () => {
    hapticImpact('medium');
    setIsLoading(true);
    try {
      const fresh = generate100ClientSimulation(products, Date.now());
      await analyticsService.saveSimulationDataset(fresh);
      setSimulation(fresh);
      setMode('SIMULATED');
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearRealOrSim = () => {
    if (mode === 'SIMULATED') {
      Alert.alert(
        'Regenerar simulación',
        'Se creará un nuevo escenario aislado de 100 clientes (30 días) sin tocar tus pedidos ni clientes reales.',
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Generar nueva', onPress: handleRegenerateSimulation },
        ]
      );
    } else {
      Alert.alert(
        'Limpiar eventos locales',
        '¿Deseas reiniciar los eventos de navegación registrados en este dispositivo? Tus pedidos reales no se verán afectados.',
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Limpiar',
            style: 'destructive',
            onPress: async () => {
              await analyticsService.clearRealEvents();
              setRealEvents([]);
            },
          },
        ]
      );
    }
  };

  const report = useMemo(() => {
    return computeBehavioralReport({
      mode,
      simulation,
      realEvents,
      realOrders: orders,
      realCustomers: customers,
    });
  }, [mode, simulation, realEvents, orders, customers]);

  const maxHourlyOrders = useMemo(() => {
    return Math.max(1, ...report.hourlySales.map((h) => h.orders));
  }, [report.hourlySales]);

  const maxWeekdayOrders = useMemo(() => {
    return Math.max(1, ...report.weekdaySales.map((w) => w.orders));
  }, [report.weekdaySales]);

  const filteredSimClients = useMemo(() => {
    if (!simulation) return [];
    const list =
      selectedPersonaFilter === 'ALL'
        ? simulation.clients
        : simulation.clients.filter((c) => c.persona === selectedPersonaFilter);
    return [...list].sort((a, b) => b.totalSpent - a.totalSpent).slice(0, 15);
  }, [simulation, selectedPersonaFilter]);

  const tagStyle = (tag: string) => {
    switch (tag) {
      case 'UX':
        return { bg: '#FEF3C7', color: '#B45309' };
      case 'PRODUCTO':
        return { bg: '#DBEAFE', color: '#1D4ED8' };
      case 'CLIENTES':
        return { bg: '#D1FAE5', color: '#047857' };
      default:
        return { bg: '#EDE9FE', color: '#6D28D9' };
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.surface} />

      <Header
        title="Analítica de Clientes"
        subtitle={
          mode === 'SIMULATED'
            ? 'Laboratorio aislado · 100 clientes (30 días)'
            : `Datos reales · ${realEvents.length} eventos locales`
        }
        showBackButton={true}
        onBackPress={() => navigation.goBack()}
        rightActionIcon="refresh-outline"
        onRightActionPress={handleClearRealOrSim}
      />

      {/* Conmutador Demo 100 Clientes vs Datos Reales */}
      <View style={styles.modeBar}>
        <TouchableOpacity
          style={[styles.modePill, mode === 'SIMULATED' && styles.modePillActive]}
          onPress={() => {
            hapticSelection();
            setMode('SIMULATED');
          }}
          activeOpacity={0.85}
        >
          <Ionicons
            name="flask-outline"
            size={15}
            color={mode === 'SIMULATED' ? '#FFFFFF' : COLORS.textSecondary}
          />
          <Text
            style={[
              styles.modePillText,
              mode === 'SIMULATED' && styles.modePillTextActive,
            ]}
          >
            Demo 100 Clientes
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.modePill, mode === 'REAL' && styles.modePillActive]}
          onPress={() => {
            hapticSelection();
            setMode('REAL');
          }}
          activeOpacity={0.85}
        >
          <Ionicons
            name="pulse-outline"
            size={15}
            color={mode === 'REAL' ? '#FFFFFF' : COLORS.textSecondary}
          />
          <Text
            style={[styles.modePillText, mode === 'REAL' && styles.modePillTextActive]}
          >
            Datos Reales
          </Text>
        </TouchableOpacity>
      </View>

      {mode === 'SIMULATED' && (
        <View style={styles.isolationNotice}>
          <Ionicons name="shield-checkmark-outline" size={14} color="#047857" />
          <Text style={styles.isolationNoticeText}>
            Simulación aislada: no modifica tus pedidos, caja ni clientes reales.
          </Text>
        </View>
      )}

      {/* Pestañas de secciones */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabsScroll}
        contentContainerStyle={styles.tabsContent}
      >
        {(
          [
            { key: 'OVERVIEW', label: 'Resumen y Consejos', icon: 'bulb-outline' },
            { key: 'TIMING', label: 'Horarios y Abandono', icon: 'time-outline' },
            { key: 'PRODUCTS', label: 'Productos', icon: 'cube-outline' },
            { key: 'CLIENTS', label: 'Tipos de Clientes', icon: 'people-outline' },
          ] as Array<{ key: DashboardTab; label: string; icon: any }>
        ).map((tab) => {
          const active = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.tabChip, active && styles.tabChipActive]}
              onPress={() => {
                hapticSelection();
                setActiveTab(tab.key);
              }}
              activeOpacity={0.8}
            >
              <Ionicons
                name={tab.icon}
                size={14}
                color={active ? COLORS.primary : COLORS.textSecondary}
              />
              <Text style={[styles.tabChipText, active && styles.tabChipTextActive]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {isLoading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Procesando comportamiento...</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* KPIs principales siempre visibles */}
          <View style={styles.kpiGrid}>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Ventas</Text>
              <Text style={styles.kpiValue}>{formatCurrency(report.totalRevenue)}</Text>
              <Text style={styles.kpiSub}>{report.completedOrders} pedidos cerrados</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Conversión</Text>
              <Text style={[styles.kpiValue, { color: '#059669' }]}>
                {report.conversionRate}%
              </Text>
              <Text style={styles.kpiSub}>de {report.totalSessions} visitas</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Abandono pago</Text>
              <Text style={[styles.kpiValue, { color: '#D97706' }]}>
                {report.abandonment.abandonmentRate}%
              </Text>
              <Text style={styles.kpiSub}>
                {formatCurrency(report.abandonment.lostRevenueEstimate)} perdidos
              </Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Ticket promedio</Text>
              <Text style={[styles.kpiValue, { color: COLORS.primary }]}>
                {formatCurrency(report.avgTicket)}
              </Text>
              <Text style={styles.kpiSub}>
                {report.activeBuyers}/{report.totalClients} compraron
              </Text>
            </View>
          </View>

          {/* TAB 1: RESUMEN, EMBUDO Y CONSEJOS */}
          {activeTab === 'OVERVIEW' && (
            <>
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="funnel-outline" size={18} color={COLORS.primary} />
                  <Text style={styles.sectionTitle}>Embudo de comportamiento</Text>
                </View>

                {report.funnel.map((step, idx) => (
                  <View key={step.key} style={styles.funnelRow}>
                    <View style={styles.funnelLabelRow}>
                      <Text style={styles.funnelLabel}>
                        {idx + 1}. {step.label}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={styles.funnelCount}>
                          {step.count} ({step.percentOfStart}%)
                        </Text>
                        {idx > 0 && step.dropOffFromPrev > 0 && (
                          <Text style={styles.funnelDropBadge}>
                            -{step.dropOffFromPrev}%
                          </Text>
                        )}
                      </View>
                    </View>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barFill,
                          {
                            width: `${Math.max(4, step.percentOfStart)}%`,
                            backgroundColor:
                              idx === report.funnel.length - 1
                                ? '#059669'
                                : step.dropOffFromPrev >= 35
                                ? '#D97706'
                                : COLORS.primary,
                          },
                        ]}
                      />
                    </View>
                  </View>
                ))}

                {report.biggestLeak && report.biggestLeak.dropPercent > 0 && (
                  <View style={styles.alertBoxWarn}>
                    <Ionicons name="alert-circle" size={16} color="#B45309" />
                    <Text style={styles.alertBoxWarnText}>
                      Mayor fuga: cae {report.biggestLeak.dropPercent}% entre "
                      {report.biggestLeak.fromLabel}" y "{report.biggestLeak.toLabel}".
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="bulb" size={18} color="#D97706" />
                  <Text style={styles.sectionTitle}>Consejos para vender más</Text>
                </View>

                <View style={{ gap: 10 }}>
                  {report.recommendations.map((rec) => {
                    const badge = tagStyle(rec.tag);
                    return (
                      <View key={rec.id} style={styles.recCard}>
                        <View style={styles.recTopRow}>
                          <View style={[styles.recTag, { backgroundColor: badge.bg }]}>
                            <Text style={[styles.recTagText, { color: badge.color }]}>
                              {rec.tag}
                            </Text>
                          </View>
                          <Text style={styles.recImpact}>{rec.impact}</Text>
                        </View>
                        <Text style={styles.recTitle}>{rec.title}</Text>
                        <Text style={styles.recDetail}>{rec.detail}</Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            </>
          )}

          {/* TAB 2: HORARIOS Y ABANDONO */}
          {activeTab === 'TIMING' && (
            <>
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="time-outline" size={18} color={COLORS.primary} />
                  <Text style={styles.sectionTitle}>Cuándo se vende y cuándo se frena</Text>
                </View>

                <View style={styles.timingCalloutRow}>
                  <View style={[styles.timingPill, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
                    <Text style={[styles.timingPillLabel, { color: '#047857' }]}>Horas pico</Text>
                    <Text style={[styles.timingPillVal, { color: '#065F46' }]}>
                      {report.peakHoursSummary}
                    </Text>
                  </View>
                  <View style={[styles.timingPill, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}>
                    <Text style={[styles.timingPillLabel, { color: '#B91C1C' }]}>Ventas lentas</Text>
                    <Text style={[styles.timingPillVal, { color: '#991B1B' }]}>
                      {report.slowHoursSummary}
                    </Text>
                  </View>
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.hourChartRow}>
                    {report.hourlySales.map((h) => {
                      const heightPct = Math.round((h.orders / maxHourlyOrders) * 100);
                      const isPeak = heightPct >= 75 && h.orders > 0;
                      return (
                        <View key={h.hour} style={styles.hourCol}>
                          <Text style={styles.hourCount}>{h.orders}</Text>
                          <View style={styles.hourBarTrack}>
                            <View
                              style={[
                                styles.hourBarFill,
                                {
                                  height: `${Math.max(4, heightPct)}%`,
                                  backgroundColor: isPeak ? '#059669' : '#3B82F6',
                                },
                              ]}
                            />
                          </View>
                          <Text style={styles.hourLabel}>{h.label}</Text>
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>

                <Text style={styles.subSectionLabel}>Ventas por día de la semana</Text>
                <View style={styles.weekdayRow}>
                  {report.weekdaySales.map((w) => {
                    const pct = Math.round((w.orders / maxWeekdayOrders) * 100);
                    return (
                      <View key={w.dayIndex} style={styles.weekdayCol}>
                        <Text style={styles.hourCount}>{w.orders}</Text>
                        <View style={styles.weekdayTrack}>
                          <View
                            style={[
                              styles.weekdayFill,
                              { height: `${Math.max(6, pct)}%` },
                            ]}
                          />
                        </View>
                        <Text style={styles.hourLabel}>{w.label}</Text>
                      </View>
                    );
                  })}
                </View>
              </View>

              {/* Abandono y tiempo en app */}
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="exit-outline" size={18} color="#DC2626" />
                  <Text style={styles.sectionTitle}>Por qué abandonan o se aburren</Text>
                </View>

                <View style={styles.timingCalloutRow}>
                  <View style={[styles.timingPill, { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }]}>
                    <Text style={styles.timingPillLabel}>Tiempo quien compra</Text>
                    <Text style={styles.timingPillVal}>
                      {report.abandonment.avgBuySessionSec}s promedio
                    </Text>
                  </View>
                  <View style={[styles.timingPill, { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}>
                    <Text style={[styles.timingPillLabel, { color: '#B45309' }]}>
                      Salen rápido (&lt;20s)
                    </Text>
                    <Text style={[styles.timingPillVal, { color: '#92400E' }]}>
                      {report.abandonment.quickExitsUnder20s} sesiones ({report.abandonment.quickExitRate}%)
                    </Text>
                  </View>
                </View>

                <Text style={styles.subSectionLabel}>Motivos de carrito abandonado</Text>
                {report.abandonment.reasons.length === 0 ? (
                  <Text style={styles.emptySmall}>Aún no hay abandonos registrados.</Text>
                ) : (
                  report.abandonment.reasons.map((r) => (
                    <View key={r.label} style={styles.metricLine}>
                      <View style={styles.funnelLabelRow}>
                        <Text style={styles.metricName}>{r.label}</Text>
                        <Text style={styles.metricValue}>
                          {r.count} ({r.percent}%)
                        </Text>
                      </View>
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barFill,
                            { width: `${Math.max(4, r.percent)}%`, backgroundColor: '#D97706' },
                          ]}
                        />
                      </View>
                    </View>
                  ))
                )}

                <Text style={styles.subSectionLabel}>Dónde salen sin comprar</Text>
                {report.abandonment.exitScreens.length === 0 ? (
                  <Text style={styles.emptySmall}>Sin sesiones abandonadas registradas.</Text>
                ) : (
                  report.abandonment.exitScreens.map((scr) => (
                    <View key={scr.screen} style={styles.simpleRow}>
                      <Text style={styles.metricName}>{scr.screen}</Text>
                      <Text style={styles.metricValue}>
                        {scr.count} ({scr.percent}%)
                      </Text>
                    </View>
                  ))
                )}

                {report.paymentBreakdown.length > 0 && (
                  <>
                    <Text style={styles.subSectionLabel}>Abandono según método de pago</Text>
                    {report.paymentBreakdown.map((pm) => (
                      <View key={pm.method} style={styles.simpleRow}>
                        <Text style={styles.metricName}>{pm.label}</Text>
                        <Text style={styles.metricValue}>
                          {pm.completed} pagos · {pm.abandonRate}% abandono
                        </Text>
                      </View>
                    ))}
                  </>
                )}
              </View>
            </>
          )}

          {/* TAB 3: PRODUCTOS Y DEMANDA INSATISFECHA */}
          {activeTab === 'PRODUCTS' && (
            <>
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="trophy-outline" size={18} color="#059669" />
                  <Text style={styles.sectionTitle}>Qué productos salen más</Text>
                </View>

                {report.topProducts.length === 0 ? (
                  <Text style={styles.emptySmall}>Sin ventas registradas en este modo.</Text>
                ) : (
                  report.topProducts.map((p, idx) => (
                    <View key={p.name} style={styles.productRow}>
                      <View style={styles.rankBadge}>
                        <Text style={styles.rankBadgeText}>{idx + 1}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.metricName} numberOfLines={1}>
                          {p.name}
                        </Text>
                        <Text style={styles.smallSub}>
                          {p.units} pedidos · {p.uniqueBuyers} clientes distintos · {p.sharePercent}% ingresos
                        </Text>
                      </View>
                      <Text style={styles.revenueTag}>{formatCurrency(p.revenue)}</Text>
                    </View>
                  ))
                )}
              </View>

              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="search-outline" size={18} color="#2563EB" />
                  <Text style={styles.sectionTitle}>Qué nuevos productos te piden</Text>
                </View>
                <Text style={styles.helperCopy}>
                  Búsquedas con 0 resultados: oportunidades directas para ampliar catálogo.
                </Text>

                {report.missedDemandSearches.length === 0 ? (
                  <Text style={styles.emptySmall}>Sin búsquedas fallidas registradas.</Text>
                ) : (
                  report.missedDemandSearches.map((m) => (
                    <View key={m.query} style={styles.simpleRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.metricName}>{m.query}</Text>
                        <Text style={styles.smallSub}>Rubro sugerido: {m.suggestedCategory}</Text>
                      </View>
                      <View style={styles.countPillBlue}>
                        <Text style={styles.countPillBlueText}>{m.count} búsquedas</Text>
                      </View>
                    </View>
                  ))
                )}
              </View>

              {report.suggestedCombos.length > 0 && (
                <View style={styles.sectionCard}>
                  <View style={styles.sectionHeader}>
                    <Ionicons name="layers-outline" size={18} color="#7C3AED" />
                    <Text style={styles.sectionTitle}>Combos que compran juntos</Text>
                  </View>

                  {report.suggestedCombos.map((cb) => (
                    <View key={cb.pair} style={styles.simpleRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.metricName}>{cb.pair}</Text>
                        <Text style={styles.smallSub}>
                          Ticket promedio: {formatCurrency(cb.avgTicket)}
                        </Text>
                      </View>
                      <Text style={styles.metricValue}>{cb.count}x</Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          )}

          {/* TAB 4: TIPOS DE CLIENTES Y ZONAS */}
          {activeTab === 'CLIENTS' && (
            <>
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="people-outline" size={18} color={COLORS.primary} />
                  <Text style={styles.sectionTitle}>Qué tipos de clientes compran más</Text>
                </View>

                <View style={{ gap: 10 }}>
                  {report.customerSegments.map((seg) => (
                    <View key={seg.persona} style={styles.segmentCard}>
                      <View style={styles.segmentTop}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                          <View style={[styles.segDot, { backgroundColor: seg.color }]} />
                          <Text style={styles.segmentTitle}>{seg.label}</Text>
                        </View>
                        <Text style={[styles.segmentRev, { color: seg.color }]}>
                          {seg.revenueShare}% ingresos
                        </Text>
                      </View>
                      <Text style={styles.smallSub}>{seg.description}</Text>
                      <View style={styles.segmentStatsRow}>
                        <Text style={styles.segmentStat}>
                          {seg.clientsCount} clientes ({seg.clientsShare}%)
                        </Text>
                        <Text style={styles.segmentStat}>
                          Ticket: {formatCurrency(seg.avgTicket)}
                        </Text>
                        <Text style={styles.segmentStat}>
                          Total: {formatCurrency(seg.totalRevenue)}
                        </Text>
                      </View>
                      <Text style={styles.segmentFav} numberOfLines={1}>
                        Favorito: {seg.topProduct}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>

              {report.topDistricts.length > 0 && (
                <View style={styles.sectionCard}>
                  <View style={styles.sectionHeader}>
                    <Ionicons name="location-outline" size={18} color="#059669" />
                    <Text style={styles.sectionTitle}>Zonas con más ventas</Text>
                  </View>
                  {report.topDistricts.map((d) => (
                    <View key={d.district} style={styles.simpleRow}>
                      <Text style={styles.metricName}>{d.district}</Text>
                      <Text style={styles.metricValue}>
                        {d.orders} pedidos · {formatCurrency(d.revenue)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {mode === 'SIMULATED' && simulation && (
                <View style={styles.sectionCard}>
                  <View style={styles.sectionHeader}>
                    <Ionicons name="person-circle-outline" size={18} color={COLORS.primary} />
                    <Text style={styles.sectionTitle}>
                      Muestra de los 100 clientes simulados
                    </Text>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6, marginBottom: 10 }}
                  >
                    {(
                      [
                        { id: 'ALL', label: 'Todos (100)' },
                        { id: 'B2B_VOLUME', label: 'Negocios' },
                        { id: 'FREQUENT_HOME', label: 'Hogares' },
                        { id: 'CHECKOUT_DROPPER', label: 'Abandonan' },
                        { id: 'WINDOW_SHOPPER', label: 'Rebote' },
                        { id: 'AT_RISK', label: 'En riesgo' },
                      ] as Array<{ id: CustomerPersonaType | 'ALL'; label: string }>
                    ).map((f) => {
                      const active = selectedPersonaFilter === f.id;
                      return (
                        <TouchableOpacity
                          key={f.id}
                          style={[styles.filterPill, active && styles.filterPillActive]}
                          onPress={() => {
                            hapticSelection();
                            setSelectedPersonaFilter(f.id);
                          }}
                        >
                          <Text
                            style={[
                              styles.filterPillText,
                              active && styles.filterPillTextActive,
                            ]}
                          >
                            {f.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  {filteredSimClients.map((c) => (
                    <View key={c.id} style={styles.clientRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.metricName}>{c.name}</Text>
                        <Text style={styles.smallSub}>
                          {c.district} · {c.ordersCount} compras · {c.abandonedCount} abandonos ·{' '}
                          {c.avgSessionSec}s/visita
                        </Text>
                      </View>
                      <Text style={styles.revenueTag}>{formatCurrency(c.totalSpent)}</Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  modeBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: 6,
  },
  modePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modePillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  modePillText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  modePillTextActive: {
    color: '#FFFFFF',
  },
  isolationNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: SPACING.md,
    marginBottom: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  isolationNoticeText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: '#065F46',
  },
  tabsScroll: {
    maxHeight: 44,
    marginBottom: 4,
  },
  tabsContent: {
    paddingHorizontal: SPACING.md,
    gap: 8,
    alignItems: 'center',
  },
  tabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabChipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: COLORS.primary,
  },
  tabChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  tabChipTextActive: {
    color: COLORS.primary,
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  scrollContent: {
    padding: SPACING.md,
    paddingBottom: 40,
    gap: 12,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  kpiCard: {
    width: '48.5%',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  kpiValue: {
    fontSize: 18,
    fontWeight: '900',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  kpiSub: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  sectionTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  helperCopy: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  subSectionLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textSecondary,
    marginTop: 8,
    marginBottom: 2,
  },
  funnelRow: {
    gap: 4,
    marginBottom: 4,
  },
  funnelLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  funnelLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
    flex: 1,
  },
  funnelCount: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  funnelDropBadge: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#B91C1C',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 6,
  },
  barTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 4,
  },
  alertBoxWarn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: RADIUS.sm,
    padding: 10,
    marginTop: 4,
  },
  alertBoxWarnText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
  },
  recCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.md,
    padding: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  recTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  recTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  recTagText: {
    fontSize: 10,
    fontWeight: '800',
  },
  recImpact: {
    fontSize: 11,
    fontWeight: '700',
    color: '#047857',
    flex: 1,
    textAlign: 'right',
  },
  recTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  recDetail: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 17,
  },
  timingCalloutRow: {
    flexDirection: 'row',
    gap: 8,
  },
  timingPill: {
    flex: 1,
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    padding: 9,
  },
  timingPillLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  timingPillVal: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  hourChartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingVertical: 8,
  },
  hourCol: {
    alignItems: 'center',
    width: 28,
    gap: 4,
  },
  hourCount: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  hourBarTrack: {
    width: 14,
    height: 82,
    backgroundColor: '#F1F5F9',
    borderRadius: 4,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  hourBarFill: {
    width: '100%',
    borderRadius: 4,
  },
  hourLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  weekdayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingTop: 6,
  },
  weekdayCol: {
    alignItems: 'center',
    flex: 1,
    gap: 4,
  },
  weekdayTrack: {
    width: 20,
    height: 64,
    backgroundColor: '#F1F5F9',
    borderRadius: 5,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  weekdayFill: {
    width: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: 5,
  },
  metricLine: {
    gap: 4,
    marginBottom: 4,
  },
  metricName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  metricValue: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textSecondary,
  },
  smallSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  simpleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  rankBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.primary,
  },
  revenueTag: {
    fontSize: 13,
    fontWeight: '800',
    color: '#047857',
  },
  countPillBlue: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  countPillBlueText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primary,
  },
  segmentCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.md,
    padding: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  segmentTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  segDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  segmentTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  segmentRev: {
    fontSize: 12,
    fontWeight: '800',
  },
  segmentStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  segmentStat: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  segmentFav: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primary,
    marginTop: 2,
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
  },
  filterPillActive: {
    backgroundColor: COLORS.primary,
  },
  filterPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },
  clientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  emptySmall: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontStyle: 'italic',
  },
});
