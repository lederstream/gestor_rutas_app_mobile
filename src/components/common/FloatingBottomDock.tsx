import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useOrders } from '../../context/OrderContext';
import { COLORS, SPACING } from '../../utils/constants';
import { hapticSelection } from '../../utils/haptics';
import { TourAnchor } from '../../presentation/components/TourAnchor';

export type DockTab =
  | 'HOME'
  | 'MAP'
  | 'ORDERS'
  | 'CUSTOMERS'
  | 'PRODUCTS'
  | 'MANIFEST'
  | 'PROFILE';

interface FloatingBottomDockProps {
  activeTab: DockTab;
  navigation: any;
  tourId?: string;
  onClientTabSelect?: (tab: 'CATALOG' | 'ORDERS') => void;
  ordersTabTourId?: string;
}

export const FloatingBottomDock: React.FC<FloatingBottomDockProps> = ({
  activeTab,
  navigation,
  tourId,
  onClientTabSelect,
  ordersTabTourId,
}) => {
  const { user } = useAuth();
  const { orders, statistics } = useOrders();

  const isAdmin = user?.role === 'ADMIN';
  const isDistributor = user?.role === 'DISTRIBUTOR';
  const isClient = user?.role === 'CLIENT';

  // Conteo operativo para badges de pestañas
  const pendingDeliveries = useMemo(() => {
    if (isDistributor) {
      const specialty = user?.specialtyCategory || 'WATER';
      return orders.filter(
        (o) =>
          o.category === specialty &&
          (o.status === 'PENDING' || o.status === 'IN_TRANSIT')
      ).length;
    }
    return statistics.pendingOrders + statistics.inTransitOrders;
  }, [isDistributor, user, orders, statistics]);

  const clientActiveOrdersCount = useMemo(() => {
    if (!isClient || !user) return 0;
    return orders.filter(
      (o) =>
        (Boolean(user.id && o.userId === user.id) ||
          Boolean(user.customerId && o.customerId === user.customerId)) &&
        (o.status === 'PENDING' || o.status === 'IN_TRANSIT')
    ).length;
  }, [isClient, user, orders]);

  // 1. Distribuidor (4 pestañas enfocadas en operación en calle)
  const distributorTabs = [
    {
      id: 'MAP' as DockTab,
      label: 'Mapa',
      iconActive: 'navigate',
      iconInactive: 'navigate-outline',
      targetScreen: 'MapRouteScreen',
      badge: 0,
    },
    {
      id: 'ORDERS' as DockTab,
      label: 'Paradas',
      iconActive: 'list',
      iconInactive: 'list-outline',
      targetScreen: 'OrderListScreen',
      badge: pendingDeliveries,
    },
    {
      id: 'MANIFEST' as DockTab,
      label: 'Mi Carga',
      iconActive: 'cube',
      iconInactive: 'cube-outline',
      targetScreen: 'RouteSummaryModalOrScreen',
      badge: 0,
    },
    {
      id: 'PROFILE' as DockTab,
      label: 'Perfil',
      iconActive: 'person',
      iconInactive: 'person-outline',
      targetScreen: 'ProfileScreen',
      badge: 0,
    },
  ];

  // 2. Administrador (5 pestañas ordenadas por frecuencia de uso: Pedidos primero, Menú al final)
  const adminTabs = [
    {
      id: 'ORDERS' as DockTab,
      label: 'Pedidos',
      iconActive: 'receipt',
      iconInactive: 'receipt-outline',
      targetScreen: 'OrderListScreen',
      badge: statistics.pendingOrders,
    },
    {
      id: 'MAP' as DockTab,
      label: 'Mapa',
      iconActive: 'navigate',
      iconInactive: 'navigate-outline',
      targetScreen: 'MapRouteScreen',
      badge: 0,
    },
    {
      id: 'CUSTOMERS' as DockTab,
      label: 'Clientes',
      iconActive: 'people',
      iconInactive: 'people-outline',
      targetScreen: 'CustomerListScreen',
      badge: 0,
    },
    {
      id: 'PRODUCTS' as DockTab,
      label: 'Catálogo',
      iconActive: 'pricetags',
      iconInactive: 'pricetags-outline',
      targetScreen: 'ProductListScreen',
      badge: 0,
    },
    {
      id: 'PROFILE' as DockTab,
      label: 'Menú',
      iconActive: 'grid',
      iconInactive: 'grid-outline',
      targetScreen: 'ProfileScreen',
      badge: 0,
    },
  ];

  // 3. Cliente (3 pestañas unificadas entre ClientHomeScreen y ProfileScreen)
  const clientTabs = [
    {
      id: 'PRODUCTS' as DockTab,
      label: 'Catálogo',
      iconActive: 'cube',
      iconInactive: 'cube-outline',
      targetScreen: 'ClientHomeScreen',
      params: { tab: 'CATALOG' as const },
      badge: 0,
    },
    {
      id: 'ORDERS' as DockTab,
      label: 'Pedidos',
      iconActive: 'receipt',
      iconInactive: 'receipt-outline',
      targetScreen: 'ClientHomeScreen',
      params: { tab: 'ORDERS' as const },
      badge: clientActiveOrdersCount,
    },
    {
      id: 'PROFILE' as DockTab,
      label: 'Perfil',
      iconActive: 'person',
      iconInactive: 'person-outline',
      targetScreen: 'ProfileScreen',
      badge: 0,
    },
  ];

  const currentTabs = isAdmin ? adminTabs : isClient ? clientTabs : distributorTabs;

  const handlePressTab = (tab: any) => {
    if (isClient && onClientTabSelect && tab.params?.tab) {
      if (tab.id === activeTab) return;
      hapticSelection();
      onClientTabSelect(tab.params.tab);
      return;
    }

    if (tab.id === activeTab && (!tab.params || activeTab === 'PROFILE')) return;
    hapticSelection();
    if (tab.params) {
      navigation.navigate(tab.targetScreen, tab.params);
    } else {
      navigation.navigate(tab.targetScreen);
    }
  };

  const dockContent = (
    <View style={styles.dockCapsule}>
      {currentTabs.map((tab) => {
        const isActive = tab.id === activeTab;

        const buttonNode = (
          <TouchableOpacity
            style={[styles.dockItem, isActive && styles.dockItemActive]}
            onPress={() => handlePressTab(tab)}
            activeOpacity={0.78}
          >
            <View style={styles.iconWrapper}>
              <Ionicons
                name={(isActive ? tab.iconActive : tab.iconInactive) as any}
                size={18}
                color={isActive ? COLORS.primary : '#64748B'}
              />

              {tab.badge > 0 && (
                <View style={styles.badgePill}>
                  <Text style={styles.badgeText} maxFontSizeMultiplier={1.1}>
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </Text>
                </View>
              )}
            </View>

            <Text
              style={[
                styles.tabLabel,
                isActive ? styles.tabLabelActive : styles.tabLabelInactive,
              ]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.15}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        );

        if (ordersTabTourId && tab.id === 'ORDERS') {
          return (
            <TourAnchor key={tab.id} id={ordersTabTourId} style={{ flex: 1 }}>
              {buttonNode}
            </TourAnchor>
          );
        }

        return <React.Fragment key={tab.id}>{buttonNode}</React.Fragment>;
      })}
    </View>
  );

  return (
    <View style={styles.dockOuterContainer} pointerEvents="box-none">
      <View style={styles.dockBackdropMask} pointerEvents="none" />

      {tourId ? (
        <TourAnchor id={tourId} style={{ width: '100%', maxWidth: 390 }}>
          {dockContent}
        </TourAnchor>
      ) : (
        dockContent
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  dockOuterContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingBottom: Platform.OS === 'ios' ? 14 : 6,
    paddingTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    zIndex: 9999,
  },
  dockBackdropMask: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: Platform.OS === 'ios' ? 76 : 62,
    backgroundColor: 'rgba(248, 250, 252, 0.94)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(226, 232, 240, 0.7)',
  },
  dockCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    width: '100%',
    maxWidth: 390,
    height: 54,
    backgroundColor: '#FFFFFF',
    borderRadius: 27,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 8,
  },
  dockItem: {
    flex: 1,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    paddingHorizontal: 2,
  },
  dockItemActive: {
    backgroundColor: '#EFF6FF',
  },
  iconWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    width: 24,
    height: 22,
  },
  tabLabel: {
    fontSize: 9.5,
    marginTop: 1,
    letterSpacing: -0.1,
  },
  tabLabelActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
  tabLabelInactive: {
    color: '#64748B',
    fontWeight: '600',
  },
  badgePill: {
    position: 'absolute',
    top: -5,
    right: -8,
    backgroundColor: COLORS.danger,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
  },
});
