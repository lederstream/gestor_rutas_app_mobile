import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  StatusBar,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { RootStackParamList } from '../navigation/RootNavigator';
import { CatalogApiService } from '../../infrastructure/services/catalogApiService';
import { ExternalProduct } from '../../domain/models/ExternalProduct';
import { COLORS, RADIUS, SPACING, SHADOWS } from '../../utils/constants';
import { formatCurrency } from '../../utils/formatters';
import { hapticImpact, hapticNotification, hapticSelection } from '../../utils/haptics';
import { Header } from '../../components/common/Header';

export const CatalogRestScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [products, setProducts] = useState<ExternalProduct[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string | null>(null);

  const fetchCatalog = useCallback(async (isPullToRefresh = false) => {
    if (isPullToRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setErrorMessage(null);

    try {
      hapticImpact('light');
      const data = await CatalogApiService.fetchRemoteCatalog();
      setProducts(data);
      const now = new Date();
      setLastUpdatedLabel(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      );
      hapticNotification('success');
    } catch (err: any) {
      setErrorMessage(err?.message || 'No se pudo consultar el servicio de catálogo.');
      hapticNotification('error');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  const handleOrderNow = (item: ExternalProduct) => {
    hapticSelection();
    navigation.navigate('CreateOrderScreen', {
      prefilledProductName: item.title,
      prefilledProductPrice: item.price,
    });
  };

  const getCategoryVisual = (category?: string) => {
    const lower = (category || '').toLowerCase();
    if (lower.includes('agua')) {
      return { icon: 'water' as const, color: '#2563EB', bg: '#EFF6FF' };
    }
    if (lower.includes('gas')) {
      return { icon: 'flame' as const, color: '#EA580C', bg: '#FFF7ED' };
    }
    if (lower.includes('pan')) {
      return { icon: 'restaurant' as const, color: '#D97706', bg: '#FFFBEB' };
    }
    if (lower.includes('limp')) {
      return { icon: 'sparkles' as const, color: '#059669', bg: '#ECFDF5' };
    }
    return { icon: 'cube-outline' as const, color: COLORS.primary, bg: '#F1F5F9' };
  };

  const renderProductItem = ({ item }: { item: ExternalProduct }) => {
    const visual = getCategoryVisual(item.category);
    return (
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View
            style={[
              styles.thumbnailPlaceholder,
              { backgroundColor: visual.bg, borderColor: `${visual.color}25` },
            ]}
          >
            <Ionicons name={visual.icon} size={28} color={visual.color} />
          </View>

          <View style={styles.cardDetailsCol}>
            <View style={[styles.categoryBadge, { backgroundColor: visual.bg }]}>
              <Text style={[styles.categoryBadgeText, { color: visual.color }]}>
                {item.category ? item.category.toUpperCase() : 'GENERAL'}
              </Text>
            </View>

            <Text style={styles.productTitle} numberOfLines={2}>
              {item.title}
            </Text>

            <View style={styles.priceRow}>
              <Text style={styles.priceLabel}>Precio:</Text>
              <Text style={styles.priceValue}>{formatCurrency(item.price)}</Text>
            </View>
          </View>
        </View>

        {item.description ? (
          <Text style={styles.productDescription} numberOfLines={2}>
            {item.description}
          </Text>
        ) : null}

        <TouchableOpacity
          style={styles.orderNowButton}
          onPress={() => handleOrderNow(item)}
          activeOpacity={0.8}
        >
          <Ionicons name="cart-outline" size={18} color="#FFFFFF" />
          <Text style={styles.orderNowButtonText}>+ Pedir ahora</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.surface} />

      <Header
        title="Catálogo Online"
        subtitle={
          products.length > 0
            ? `${products.length} productos disponibles`
            : 'Almacén en línea'
        }
        showBackButton
        onBackPress={() => navigation.goBack()}
        rightActionIcon="refresh-outline"
        onRightActionPress={() => fetchCatalog(true)}
      />

      {/* Barra de acción explícita para cargar/actualizar el servicio REST */}
      <View style={styles.actionBar}>
        <View style={styles.actionInfoCol}>
          <Text style={styles.actionTitle}>
            {products.length > 0
              ? `${products.length} artículos obtenidos`
              : 'Catálogo en línea'}
          </Text>
          <Text style={styles.actionSub}>
            {lastUpdatedLabel
              ? `Última consulta: ${lastUpdatedLabel}`
              : 'Consulta en línea bajo demanda'}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.loadActionBtn, (isLoading || isRefreshing) && styles.buttonDisabled]}
          onPress={() => fetchCatalog(false)}
          disabled={isLoading || isRefreshing}
          activeOpacity={0.82}
        >
          <Ionicons name="cloud-download-outline" size={16} color="#FFFFFF" />
          <Text style={styles.loadActionBtnText}>
            {products.length > 0 ? 'Actualizar' : 'Cargar productos'}
          </Text>
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingMessage}>Cargando productos...</Text>
          <Text style={styles.loadingSubMessage}>
            Obteniendo productos disponibles...
          </Text>
        </View>
      ) : errorMessage ? (
        <View style={styles.centerContainer}>
          <View style={styles.errorCard}>
            <Ionicons name="alert-circle" size={48} color={COLORS.danger} />
            <Text style={styles.errorTitle}>Error al cargar catálogo</Text>
            <Text style={styles.errorMessage}>{errorMessage}</Text>

            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => fetchCatalog(false)}
              activeOpacity={0.8}
            >
              <Ionicons name="refresh" size={18} color="#FFFFFF" />
              <Text style={styles.retryButtonText}>Reintentar</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <FlatList
          data={products}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderProductItem}
          contentContainerStyle={[styles.listContent, { paddingBottom: 28 }]}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.centerContainer}>
              <Ionicons name="cube-outline" size={48} color={COLORS.textMuted} />
              <Text style={styles.loadingMessage}>Sin productos cargados</Text>
              <TouchableOpacity
                style={[styles.retryButton, { marginTop: 14 }]}
                onPress={() => fetchCatalog(false)}
                activeOpacity={0.8}
              >
                <Ionicons name="cloud-download-outline" size={18} color="#FFFFFF" />
                <Text style={styles.retryButtonText}>Cargar productos</Text>
              </TouchableOpacity>
            </View>
          }
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => fetchCatalog(true)}
              colors={[COLORS.primary]}
              tintColor={COLORS.primary}
            />
          }
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    gap: 10,
  },
  actionInfoCol: {
    flex: 1,
  },
  actionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  actionSub: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  loadActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: RADIUS.md,
    minHeight: 40,
    gap: 6,
  },
  loadActionBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  listContent: {
    padding: SPACING.md,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    ...SHADOWS.card,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    gap: 12,
  },
  thumbnailPlaceholder: {
    width: 72,
    height: 72,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardDetailsCol: {
    flex: 1,
    justifyContent: 'center',
  },
  categoryBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    marginBottom: 4,
  },
  categoryBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  productTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    lineHeight: 20,
    marginBottom: 4,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  priceLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  priceValue: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.primary,
  },
  productDescription: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 8,
    lineHeight: 16,
  },
  orderNowButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    borderRadius: RADIUS.md,
    minHeight: 44,
    marginTop: 12,
    gap: 8,
  },
  orderNowButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  loadingMessage: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 14,
    textAlign: 'center',
  },
  loadingSubMessage: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 6,
    textAlign: 'center',
  },
  errorCard: {
    backgroundColor: COLORS.surface,
    padding: SPACING.xl,
    borderRadius: RADIUS.xl,
    alignItems: 'center',
    width: '100%',
    ...SHADOWS.card,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.danger,
    marginTop: 12,
  },
  errorMessage: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 20,
    lineHeight: 18,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    minHeight: 48,
    gap: 8,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
