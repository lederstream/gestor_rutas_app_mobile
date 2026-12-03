import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  TextInput,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../../utils/constants';

export interface DistrictManagerModalProps {
  visible: boolean;
  districts: string[];
  newDistrictInput: string;
  editingDistrictOldName: string | null;
  editingDistrictNewInput: string;
  onChangeNewDistrict: (val: string) => void;
  onChangeEditingDistrict: (val: string) => void;
  onAddDistrict: () => void;
  onStartEdit: (name: string) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onDeleteDistrict: (name: string) => void;
  onResetDefault: () => void;
  onClose: () => void;
}

export const DistrictManagerModal: React.FC<DistrictManagerModalProps> = ({
  visible,
  districts,
  newDistrictInput,
  editingDistrictOldName,
  editingDistrictNewInput,
  onChangeNewDistrict,
  onChangeEditingDistrict,
  onAddDistrict,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onDeleteDistrict,
  onResetDefault,
  onClose,
}) => {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={styles.iconBox}>
                <Ionicons name="map" size={16} color="#059669" />
              </View>
              <View>
                <Text style={styles.title}>Distritos de Cobertura</Text>
                <Text style={styles.subtitle}>Tacna y Zonas Autorizadas</Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close-circle" size={24} color={COLORS.textMuted} />
            </TouchableOpacity>
          </View>

          <View style={styles.addRow}>
            <TextInput
              style={styles.addInput}
              placeholder="Nombre del distrito..."
              placeholderTextColor={COLORS.textMuted}
              value={newDistrictInput}
              onChangeText={onChangeNewDistrict}
              maxLength={60}
            />
            <TouchableOpacity
              style={styles.addBtn}
              onPress={onAddDistrict}
              activeOpacity={0.8}
            >
              <Ionicons name="add" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: 280 }} showsVerticalScrollIndicator={false}>
            {districts.map((dist, idx) => {
              const isEditingThis = editingDistrictOldName === dist;
              return (
                <View key={dist + idx} style={styles.itemCard}>
                  {isEditingThis ? (
                    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <TextInput
                        style={styles.editInput}
                        value={editingDistrictNewInput}
                        onChangeText={onChangeEditingDistrict}
                        autoFocus={true}
                        maxLength={60}
                      />
                      <TouchableOpacity style={styles.saveEditBtn} onPress={onSaveEdit}>
                        <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.cancelEditBtn} onPress={onCancelEdit}>
                        <Ionicons name="close" size={16} color="#64748B" />
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <>
                      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Ionicons name="location" size={15} color={COLORS.primary} />
                        <Text style={styles.itemText}>{dist}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <TouchableOpacity
                          style={styles.actionBtn}
                          onPress={() => onStartEdit(dist)}
                          activeOpacity={0.7}
                        >
                          <Ionicons name="pencil" size={14} color={COLORS.primary} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.actionBtn, { backgroundColor: '#FEF2F2' }]}
                          onPress={() => onDeleteDistrict(dist)}
                          activeOpacity={0.7}
                        >
                          <Ionicons name="trash-outline" size={14} color={COLORS.danger} />
                        </TouchableOpacity>
                      </View>
                    </>
                  )}
                </View>
              );
            })}
          </ScrollView>

          <View style={styles.bottomRow}>
            <TouchableOpacity
              style={styles.resetBtn}
              onPress={onResetDefault}
              activeOpacity={0.7}
            >
              <Ionicons name="refresh-outline" size={14} color="#64748B" />
              <Text style={styles.resetBtnText}>Restablecer Tacna</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              activeOpacity={0.85}
            >
              <Text style={styles.closeBtnText}>Listo</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  subtitle: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
  },
  addRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  addInput: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 13.5,
    color: COLORS.textPrimary,
  },
  addBtn: {
    width: 42,
    height: 42,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  itemText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  editInput: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    height: 36,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  saveEditBtn: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.sm,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelEditBtn: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.sm,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtn: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.sm,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  resetBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#64748B',
  },
  closeBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
  },
  closeBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
});
