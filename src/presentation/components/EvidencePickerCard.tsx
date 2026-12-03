import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Alert,
  Modal,
  ActivityIndicator,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../utils/constants';
import { hapticImpact, hapticNotification } from '../../utils/haptics';

export interface EvidencePickerCardProps {
  localUri?: string;
  remoteUrl?: string;
  onImageSelected: (uri: string) => void;
  onImageRemoved?: () => void;
  title?: string;
  subtitle?: string;
  editable?: boolean;
}

export const EvidencePickerCard: React.FC<EvidencePickerCardProps> = ({
  localUri,
  remoteUrl,
  onImageSelected,
  onImageRemoved,
  title = 'Foto o comprobante',
  subtitle,
  editable = true,
}) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  const displayUri = remoteUrl || localUri;
  const isBackedUpInCloud = Boolean(remoteUrl);

  const handleCaptureCamera = async () => {
    try {
      setIsProcessing(true);
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        hapticNotification('warning');
        Alert.alert(
          'Permiso de Cámara Requerido',
          'Activa el permiso de cámara en la configuración de tu dispositivo para capturar fotografías.'
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.52,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        hapticNotification('success');
        onImageSelected(result.assets[0].uri);
      }
    } catch {
      hapticNotification('error');
      Alert.alert(
        'Cámara no disponible',
        'No se pudo abrir la cámara en este dispositivo. Puedes seleccionar una imagen desde la galería.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePickGallery = async () => {
    try {
      setIsProcessing(true);
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        hapticNotification('warning');
        Alert.alert(
          'Permiso de Galería Requerido',
          'Activa el acceso a fotos en tu dispositivo para adjuntar comprobantes.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.52,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        hapticNotification('success');
        onImageSelected(result.assets[0].uri);
      }
    } catch {
      hapticNotification('error');
      Alert.alert('Error', 'No se pudo seleccionar la imagen desde la galería.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmRemove = () => {
    if (!onImageRemoved) return;
    Alert.alert(
      'Quitar Evidencia',
      '¿Deseas eliminar la fotografía adjunta de este pedido?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => {
            hapticImpact('medium');
            onImageRemoved();
          },
        },
      ]
    );
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <Ionicons name="camera-outline" size={16} color={COLORS.primary} />
            <Text style={styles.title}>{title}</Text>
          </View>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>

        {displayUri && (
          <View
            style={[
              styles.cloudBadge,
              isBackedUpInCloud ? styles.cloudBadgeSynced : styles.cloudBadgePending,
            ]}
          >
            <Ionicons
              name={isBackedUpInCloud ? 'cloud-done-outline' : 'cloud-upload-outline'}
              size={12}
              color={isBackedUpInCloud ? '#059669' : '#B45309'}
            />
            <Text
              style={[
                styles.cloudBadgeText,
                { color: isBackedUpInCloud ? '#059669' : '#B45309' },
              ]}
            >
              {isBackedUpInCloud ? 'En nube' : 'Local'}
            </Text>
          </View>
        )}
      </View>

      {displayUri ? (
        <View style={styles.previewWrapper}>
          <TouchableOpacity
            onPress={() => {
              hapticImpact('light');
              setIsPreviewOpen(true);
            }}
            activeOpacity={0.9}
          >
            <Image source={{ uri: displayUri }} style={styles.previewImage} resizeMode="cover" />
            <View style={styles.zoomHintBadge}>
              <Ionicons name="expand-outline" size={12} color="#FFFFFF" />
              <Text style={styles.zoomHintText}>Ampliar</Text>
            </View>
          </TouchableOpacity>
        </View>
      ) : null}

      {editable && (
        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.actionBtnPrimary}
            onPress={handleCaptureCamera}
            disabled={isProcessing}
            activeOpacity={0.85}
          >
            {isProcessing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="camera" size={16} color="#FFFFFF" />
                <Text style={styles.actionBtnPrimaryText}>
                  {displayUri ? 'Nueva Foto' : 'Tomar Foto'}
                </Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionBtnSecondary}
            onPress={handlePickGallery}
            disabled={isProcessing}
            activeOpacity={0.85}
          >
            <Ionicons name="images-outline" size={16} color={COLORS.primary} />
            <Text style={styles.actionBtnSecondaryText}>Galería</Text>
          </TouchableOpacity>

          {displayUri && onImageRemoved && (
            <TouchableOpacity
              style={styles.removeBtn}
              onPress={handleConfirmRemove}
              disabled={isProcessing}
              activeOpacity={0.8}
            >
              <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Modal de vista previa ampliada */}
      <Modal
        visible={isPreviewOpen}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsPreviewOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={styles.modalCloseBtn}
            onPress={() => setIsPreviewOpen(false)}
            activeOpacity={0.8}
          >
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </TouchableOpacity>
          {displayUri && (
            <Image
              source={{ uri: displayUri }}
              style={styles.fullPreviewImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: SPACING.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  subtitle: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 2,
    lineHeight: 15,
  },
  cloudBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  cloudBadgeSynced: {
    backgroundColor: '#ECFDF5',
  },
  cloudBadgePending: {
    backgroundColor: '#FEF3C7',
  },
  cloudBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  previewWrapper: {
    marginBottom: 10,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    position: 'relative',
  },
  previewImage: {
    width: '100%',
    height: 170,
    backgroundColor: '#F1F5F9',
  },
  zoomHintBadge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
  },
  zoomHintText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    minHeight: 44,
    gap: 6,
    paddingHorizontal: 12,
  },
  actionBtnPrimaryText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  actionBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: RADIUS.md,
    minHeight: 44,
    gap: 6,
    paddingHorizontal: 12,
  },
  actionBtnSecondaryText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primary,
  },
  removeBtn: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCloseBtn: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 10,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullPreviewImage: {
    width: '100%',
    height: '80%',
  },
});
