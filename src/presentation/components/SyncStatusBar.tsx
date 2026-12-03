import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../utils/constants';
import { hapticImpact } from '../../utils/haptics';

export interface SyncStatusBarProps {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  isCloudConfigured: boolean;
  onSyncPress: () => void;
  compact?: boolean;
  hideWhenSynced?: boolean;
}

const formatTimeShort = (iso?: string | null): string => {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  } catch {
    return '';
  }
};

export const SyncStatusBar: React.FC<SyncStatusBarProps> = ({
  isOnline,
  isSyncing,
  pendingCount,
  lastSyncAt,
  lastSyncError,
  isCloudConfigured,
  onSyncPress,
  compact = false,
  hideWhenSynced = false,
}) => {
  const canSync = isOnline && !isSyncing && isCloudConfigured;
  const needsManualAction = isSyncing || pendingCount > 0 || Boolean(lastSyncError);

  if (
    hideWhenSynced &&
    isOnline &&
    !isSyncing &&
    pendingCount === 0 &&
    !lastSyncError &&
    isCloudConfigured
  ) {
    return null;
  }

  const statusTone = !isOnline
    ? {
        bg: '#FEF2F2',
        border: '#FECACA',
        dot: '#EF4444',
        titleColor: '#991B1B',
        subColor: '#B91C1C',
      }
    : pendingCount > 0
    ? {
        bg: '#FFFBEB',
        border: '#FDE68A',
        dot: '#F59E0B',
        titleColor: '#92400E',
        subColor: '#B45309',
      }
    : {
        bg: '#ECFDF5',
        border: '#A7F3D0',
        dot: '#10B981',
        titleColor: '#065F46',
        subColor: '#047857',
      };

  const primaryTitle = !isOnline
    ? 'Sin conexión'
    : !isCloudConfigured
    ? 'Modo local'
    : isSyncing
    ? 'Sincronizando...'
    : pendingCount > 0
    ? `${pendingCount} ${pendingCount === 1 ? 'pendiente' : 'pendientes'}`
    : 'Todo al día';

  const secondaryText = lastSyncError
    ? lastSyncError
    : !isOnline
    ? pendingCount > 0
      ? `${pendingCount} por subir al volver la señal`
      : 'Guardado en este dispositivo'
    : !isCloudConfigured
    ? 'Respaldo en la nube no disponible'
    : lastSyncAt
    ? `Actualizado ${formatTimeShort(lastSyncAt)}`
    : pendingCount > 0
    ? 'Listo para respaldar'
    : 'Datos respaldados';

  const handlePress = () => {
    if (!canSync) return;
    hapticImpact('light');
    onSyncPress();
  };

  return (
    <View
      style={[
        styles.container,
        compact && styles.containerCompact,
        { backgroundColor: statusTone.bg, borderColor: statusTone.border },
      ]}
    >
      <View style={styles.leftCol}>
        <View style={styles.titleRow}>
          <View style={[styles.statusDot, { backgroundColor: statusTone.dot }]} />
          <Text
            style={[styles.titleText, { color: statusTone.titleColor }]}
            numberOfLines={1}
          >
            {primaryTitle}
          </Text>
        </View>

        <Text
          style={[
            styles.subText,
            { color: lastSyncError ? COLORS.danger : statusTone.subColor },
          ]}
          numberOfLines={2}
        >
          {secondaryText}
        </Text>
      </View>

      {needsManualAction ? (
        <TouchableOpacity
          style={[
            styles.syncButton,
            !canSync && styles.syncButtonDisabled,
            pendingCount > 0 && canSync && styles.syncButtonHighlight,
          ]}
          onPress={handlePress}
          disabled={!canSync}
          activeOpacity={0.8}
        >
          {isSyncing ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <Ionicons
                name={pendingCount > 0 ? 'cloud-upload-outline' : 'refresh-outline'}
                size={15}
                color={canSync ? '#FFFFFF' : '#94A3B8'}
              />
              <Text
                style={[
                  styles.syncButtonText,
                  !canSync && styles.syncButtonTextDisabled,
                ]}
              >
                {pendingCount > 0 ? 'Subir ahora' : 'Reintentar'}
              </Text>
            </>
          )}
        </TouchableOpacity>
      ) : (
        <View style={styles.passiveSyncBadge}>
          <Ionicons
            name={isOnline && isCloudConfigured ? 'cloud-done-outline' : 'cloud-offline-outline'}
            size={14}
            color={statusTone.subColor}
          />
          <Text style={[styles.passiveSyncText, { color: statusTone.subColor }]}>
            {isOnline && isCloudConfigured ? 'Automático' : 'Local'}
          </Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: SPACING.md,
    gap: 10,
  },
  containerCompact: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.sm,
    marginBottom: 4,
    paddingVertical: 8,
  },
  leftCol: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  titleText: {
    fontSize: 12.5,
    fontWeight: '800',
    flex: 1,
  },
  subText: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
    lineHeight: 14,
  },
  syncButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    gap: 5,
    minWidth: 92,
    minHeight: 36,
  },
  syncButtonHighlight: {
    backgroundColor: '#D97706',
  },
  syncButtonDisabled: {
    backgroundColor: '#E2E8F0',
  },
  syncButtonText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  syncButtonTextDisabled: {
    color: '#94A3B8',
  },
  passiveSyncBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.7)',
  },
  passiveSyncText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
