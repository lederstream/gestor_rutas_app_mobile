import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Alert,
  Linking,
  StatusBar,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { RootStackParamList } from '../navigation/RootNavigator';
import { useAuth } from '../context/AuthContext';
import { useOrders } from '../context/OrderContext';
import { useProducts } from '../context/ProductContext';
import { UserAccount, VehicleAvailabilityStatus } from '../models/User';
import { ProductCategory } from '../models/Order';
import {
  calculateActiveTruckPayloadKg,
  getActiveOrdersForDriver,
  getDriverAllowedCategories,
} from '../domain/services/dispatchEngine';
import { COLORS, RADIUS, SPACING, TOUCH_TARGET } from '../utils/constants';
import { Header } from '../components/common/Header';
import { FloatingBottomDock } from '../components/common/FloatingBottomDock';
import { hapticImpact, hapticSelection } from '../utils/haptics';
import { buildTelUrl, buildWhatsAppUrl } from '../utils/security';

type Props = NativeStackScreenProps<RootStackParamList, 'DriverListScreen'>;

export const DriverListScreen: React.FC<Props> = ({ navigation }) => {
  const { accounts, registerUser, updateAccount, deleteAccount } = useAuth();
  const { orders } = useOrders();
  const { products } = useProducts();

  // Estados de Búsqueda y Filtro por Rubro
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  // Estados de Modal Formulario (Crear / Editar)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<UserAccount | null>(null);

  // Campos del formulario
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formVehicle, setFormVehicle] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formCategory, setFormCategory] = useState<ProductCategory>('WATER');
  const [formAllowedCategories, setFormAllowedCategories] = useState<ProductCategory[]>(['WATER']);
  const [formMaxWeightKg, setFormMaxWeightKg] = useState('800');
  const [formAvailability, setFormAvailability] = useState<VehicleAvailabilityStatus>('AVAILABLE');
  const [formUsername, setFormUsername] = useState('');

  // Obtener lista reactiva de distribuidores
  const allDrivers = useMemo(() => {
    return accounts.filter((a) => a.role === 'DISTRIBUTOR');
  }, [accounts]);

  // Filtrado de distribuidores por texto y por rubro
  const filteredDrivers = useMemo(() => {
    return allDrivers.filter((driver) => {
      // Filtro por Rubro
      if (categoryFilter !== 'ALL' && driver.specialtyCategory !== categoryFilter) {
        return false;
      }
      // Filtro por Buscador
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        driver.name.toLowerCase().includes(q) ||
        driver.phone.includes(q) ||
        (driver.driverCode && driver.driverCode.toLowerCase().includes(q)) ||
        (driver.vehicleInfo && driver.vehicleInfo.toLowerCase().includes(q))
      );
    });
  }, [allDrivers, categoryFilter, searchQuery]);

  // Pedidos activos asignados a cada chofer en ruta
  const getActiveOrdersCountForDriver = (driverName: string) => {
    return orders.filter(
      (o) =>
        o.driverAssigned &&
        o.driverAssigned.toLowerCase().includes(driverName.toLowerCase()) &&
        (o.status === 'PENDING' || o.status === 'IN_TRANSIT')
    ).length;
  };

  // Abrir Modal para Crear
  const handleOpenCreateModal = () => {
    hapticImpact('light');
    setEditingDriver(null);
    setFormName('');
    setFormPhone('');
    setFormEmail('');
    setFormVehicle('');
    setFormCode(`DIST-0${allDrivers.length + 1}`);
    setFormCategory('WATER');
    setFormAllowedCategories(['WATER']);
    setFormMaxWeightKg('800');
    setFormAvailability('AVAILABLE');
    setFormUsername(`dist_${Date.now().toString().slice(-4)}`);
    setIsModalOpen(true);
  };

  // Abrir Modal para Editar
  const handleOpenEditModal = (driver: UserAccount) => {
    hapticImpact('light');
    setEditingDriver(driver);
    setFormName(driver.name);
    setFormPhone(driver.phone);
    setFormEmail(driver.email || '');
    setFormVehicle(driver.vehicleInfo || '');
    setFormCode(driver.driverCode || '');
    const allowed = getDriverAllowedCategories(driver);
    setFormCategory(driver.specialtyCategory || allowed[0] || 'WATER');
    setFormAllowedCategories(allowed);
    setFormMaxWeightKg(String(driver.maxWeightKg || 800));
    setFormAvailability(driver.availabilityStatus || 'AVAILABLE');
    setFormUsername(driver.username);
    setIsModalOpen(true);
  };

  const handleToggleAllowedCategory = (cat: ProductCategory) => {
    hapticSelection();
    // Regla de seguridad Osinergmin: Gas GLP siempre viaja en unidad exclusiva
    if (cat === 'GAS') {
      setFormAllowedCategories(['GAS']);
      setFormCategory('GAS');
      return;
    }
    setFormAllowedCategories((prev) => {
      const withoutGas = prev.filter((c) => c !== 'GAS');
      if (withoutGas.includes(cat)) {
        const next = withoutGas.filter((c) => c !== cat);
        const safeNext = next.length > 0 ? next : [cat];
        setFormCategory(safeNext[0]);
        return safeNext;
      }
      const next = [...withoutGas, cat];
      setFormCategory(next[0]);
      return next;
    });
  };

  // Guardar Conductor (Create or Update)
  const handleSaveDriver = async () => {
    if (!formName.trim()) {
      Alert.alert('Nombre Requerido', 'Por favor ingresa el nombre del distribuidor.');
      return;
    }
    if (!formPhone.trim()) {
      Alert.alert('Teléfono Requerido', 'Ingresa el número celular de contacto.');
      return;
    }

    const catLabelMap: Record<ProductCategory, string> = {
      WATER: 'Distribuidor de Agua Purificada',
      GAS: 'Distribuidor de Gas GLP',
      BAKERY: 'Distribuidor de Panadería',
      CLEANING: 'Distribuidor de Productos de Limpieza',
    };

    const parsedWeight = Math.max(100, parseInt(formMaxWeightKg, 10) || 800);
    const finalAllowed =
      formAllowedCategories.length > 0 ? formAllowedCategories : [formCategory];
    const primaryCat = finalAllowed[0];

    if (editingDriver) {
      const updated: UserAccount = {
        ...editingDriver,
        name: formName.trim(),
        phone: formPhone.trim(),
        email: formEmail.trim().toLowerCase() || editingDriver.email,
        vehicleInfo: formVehicle.trim() || undefined,
        driverCode: formCode.trim() || undefined,
        specialtyCategory: primaryCat,
        specialtyLabel: catLabelMap[primaryCat],
        allowedCategories: finalAllowed,
        maxWeightKg: parsedWeight,
        availabilityStatus: formAvailability,
      };
      await updateAccount(updated);
      Alert.alert('Distribuidor Actualizado', `${updated.name} fue actualizado exitosamente.`);
    } else {
      const newAcc: UserAccount = {
        id: `user-dist-${Date.now()}`,
        username: formUsername.trim().toLowerCase() || `dist_${Date.now()}`,
        email: formEmail.trim().toLowerCase() || undefined,
        name: formName.trim(),
        phone: formPhone.trim(),
        role: 'DISTRIBUTOR',
        vehicleInfo: formVehicle.trim() || `Camión (Placa Z${Math.floor(100 + Math.random() * 900)})`,
        driverCode: formCode.trim() || `DIST-0${allDrivers.length + 1}`,
        specialtyCategory: primaryCat,
        specialtyLabel: catLabelMap[primaryCat],
        allowedCategories: finalAllowed,
        maxWeightKg: parsedWeight,
        maxStops: 22,
        availabilityStatus: formAvailability,
      };
      await registerUser(newAcc);
      Alert.alert(
        'Distribuidor Registrado',
        `${newAcc.name} fue agregado a la flota. Recuerda habilitar su rol de distribuidor en la gestión de cuentas.`
      );
    }

    setIsModalOpen(false);
  };

  // Confirmar Eliminación (Delete)
  const handleDeleteDriver = (driver: UserAccount) => {
    if (allDrivers.length <= 1) {
      Alert.alert('Operación Bloqueada', 'Debe mantenerse al menos un distribuidor activo en la flota.');
      return;
    }

    Alert.alert(
      'Dar de Baja Distribuidor',
      `¿Deseas retirar a ${driver.name} (${driver.driverCode || 'Distribuidor'}) de la flota activa?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Sí, Eliminar',
          style: 'destructive',
          onPress: async () => {
            await deleteAccount(driver.id);
          },
        },
      ]
    );
  };

  // Llamada telefónica
  const handleCall = (phone: string, name: string) => {
    const telUrl = buildTelUrl(phone);
    if (!telUrl) {
      Alert.alert('Contacto', `Número no válido para ${name}.`);
      return;
    }
    Linking.openURL(telUrl).catch(() => {
      Alert.alert('Contacto', `Llamar a ${name}: ${phone}`);
    });
  };

  // WhatsApp
  const handleWhatsApp = (phone: string, name: string) => {
    const waUrl = buildWhatsAppUrl(
      phone,
      `Hola ${name}, te saludamos de la Central de Despacho.`
    );
    if (!waUrl) {
      Alert.alert('WhatsApp', `Número no válido para ${name}.`);
      return;
    }
    Linking.openURL(waUrl).catch(() => {
      Alert.alert('WhatsApp', `Enviar mensaje a ${phone}`);
    });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.surface} />

      <Header
        title="Flota y Distribuidores"
        subtitle={`${allDrivers.length} choferes especializados en ruta`}
        showBackButton={true}
        onBackPress={() => navigation.goBack()}
        rightActionIcon="person-add"
        onRightActionPress={handleOpenCreateModal}
      />

      {/* Buscador Rápido */}
      <View style={styles.searchSection}>
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={18} color="#94A3B8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Buscar por chofer, placa o código..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Píldoras de Filtro por Rubro Especializado */}
      <View style={styles.filterScrollWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScrollContent}
        >
          {[
            { key: 'ALL', label: `✨ Todos (${allDrivers.length})` },
            { key: 'WATER', label: '💧 Agua' },
            { key: 'GAS', label: '🔥 Gas GLP' },
            { key: 'BAKERY', label: '🥖 Panadería' },
            { key: 'CLEANING', label: '🧴 Limpieza' },
          ].map((cat) => (
            <TouchableOpacity
              key={cat.key}
              style={[
                styles.categoryFilterChip,
                categoryFilter === cat.key && styles.categoryFilterChipActive,
              ]}
              onPress={() => {
                hapticSelection();
                setCategoryFilter(cat.key);
              }}
              activeOpacity={0.75}
            >
              <Text
                style={[
                  styles.categoryFilterChipText,
                  categoryFilter === cat.key && styles.categoryFilterChipTextActive,
                ]}
              >
                {cat.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Lista de Distribuidores */}
      <FlatList
        data={filteredDrivers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons name="people-outline" size={56} color="#CBD5E1" />
            <Text style={styles.emptyTitle}>No se encontraron distribuidores</Text>
            <Text style={styles.emptySubtitle}>
              Prueba cambiando el término de búsqueda o registra un nuevo conductor.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const categoryEmoji =
            item.specialtyCategory === 'GAS'
              ? '🔥'
              : item.specialtyCategory === 'BAKERY'
              ? '🥖'
              : item.specialtyCategory === 'CLEANING'
              ? '🧴'
              : '💧';

          const activeCount = getActiveOrdersCountForDriver(item.name);
          const driverActiveOrders = getActiveOrdersForDriver(item, orders);
          const activeKg = calculateActiveTruckPayloadKg(driverActiveOrders, products);
          const maxKg = item.maxWeightKg || 800;
          const loadPct = Math.min(100, Math.round((activeKg / maxKg) * 100));
          const allowedCats = getDriverAllowedCategories(item);
          const availStatus = item.availabilityStatus || 'AVAILABLE';
          const statusMeta =
            availStatus === 'MAINTENANCE'
              ? { label: 'Mantenimiento', bg: '#FEE2E2', color: '#B91C1C' }
              : availStatus === 'ON_ROUTE'
              ? { label: 'En ruta', bg: '#DBEAFE', color: '#1D4ED8' }
              : { label: 'Disponible', bg: '#D1FAE5', color: '#047857' };

          return (
            <View style={styles.driverCard}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.avatarEmojiBadge}>
                  <Text style={{ fontSize: 22 }}>{categoryEmoji}</Text>
                </View>

                <View style={{ flex: 1, marginLeft: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.driverName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <View
                      style={{
                        backgroundColor: statusMeta.bg,
                        paddingHorizontal: 7,
                        paddingVertical: 2,
                        borderRadius: 999,
                      }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '800', color: statusMeta.color }}>
                        {statusMeta.label}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.driverCodeRow}>
                    <Text style={styles.driverCodeText}>{item.driverCode || 'DIST'}</Text>
                    <Text style={styles.driverDot}>•</Text>
                    <Text style={styles.driverSpecialtyText} numberOfLines={1}>
                      {allowedCats.includes('GAS')
                        ? 'Gas GLP (Exclusivo)'
                        : allowedCats
                            .map((c) =>
                              c === 'WATER'
                                ? 'Agua'
                                : c === 'BAKERY'
                                ? 'Panadería'
                                : c === 'CLEANING'
                                ? 'Limpieza'
                                : c
                            )
                            .join(' + ')}
                    </Text>
                  </View>
                </View>

                {/* Acciones de Edición y Eliminación */}
                <View style={styles.cardActionsRow}>
                  <TouchableOpacity
                    style={styles.cardActionIconBtn}
                    onPress={() => handleOpenEditModal(item)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="pencil" size={15} color={COLORS.primary} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.cardActionIconBtn, { backgroundColor: '#FEF2F2' }]}
                    onPress={() => handleDeleteDriver(item)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="trash-outline" size={15} color={COLORS.danger} />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Datos del Vehículo y Entregas Activas */}
              <View style={styles.detailsRow}>
                <View style={styles.detailItem}>
                  <Ionicons name="car-outline" size={14} color="#64748B" />
                  <Text style={styles.detailItemText} numberOfLines={1}>
                    {item.vehicleInfo || 'Camión de Carga'}
                  </Text>
                </View>

                <View style={styles.detailItem}>
                  <Ionicons name="cube-outline" size={14} color={COLORS.primary} />
                  <Text style={[styles.detailItemText, { fontWeight: '700', color: COLORS.primary }]}>
                    {activeCount} {activeCount === 1 ? 'activo' : 'activos'}
                  </Text>
                </View>
              </View>

              {/* Barra de ocupación física en kg */}
              <View style={{ marginTop: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B' }}>
                    Carga activa en tolva
                  </Text>
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '800',
                      color: loadPct >= 90 ? '#DC2626' : '#0F172A',
                    }}
                  >
                    {activeKg} / {maxKg} kg ({loadPct}%)
                  </Text>
                </View>
                <View style={{ height: 6, backgroundColor: '#F1F5F9', borderRadius: 3, overflow: 'hidden' }}>
                  <View
                    style={{
                      width: `${Math.max(3, loadPct)}%`,
                      height: '100%',
                      backgroundColor:
                        loadPct >= 90 ? '#DC2626' : loadPct >= 70 ? '#D97706' : '#059669',
                    }}
                  />
                </View>
              </View>

              {/* Botones de Contacto Rápido */}
              <View style={styles.contactRow}>
                <TouchableOpacity
                  style={styles.contactBtn}
                  onPress={() => handleCall(item.phone, item.name)}
                  activeOpacity={0.75}
                >
                  <Ionicons name="call" size={13} color="#2563EB" />
                  <Text style={styles.contactBtnText}>Llamar</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.contactBtn, styles.whatsappBtn]}
                  onPress={() => handleWhatsApp(item.phone, item.name)}
                  activeOpacity={0.75}
                >
                  <Ionicons name="logo-whatsapp" size={13} color="#16A34A" />
                  <Text style={[styles.contactBtnText, { color: '#16A34A' }]}>WhatsApp</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        }}
      />

      {/* Floating Dock de Navegación */}
      <FloatingBottomDock activeTab="PROFILE" navigation={navigation} />

      {/* MODAL: FORMULARIO AGREGAR / EDITAR DISTRIBUIDOR */}
      <Modal
        visible={isModalOpen}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setIsModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons
                  name={editingDriver ? 'pencil' : 'person-add'}
                  size={20}
                  color={COLORS.primary}
                />
                <Text style={styles.modalTitle}>
                  {editingDriver ? 'Editar Distribuidor' : 'Nuevo Distribuidor'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setIsModalOpen(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
              <Text style={styles.inputLabel}>Nombre</Text>
              <TextInput
                style={styles.textInput}
                value={formName}
                onChangeText={setFormName}
                placeholder="Marco Mamani"
                placeholderTextColor="#94A3B8"
              />

              <Text style={styles.inputLabel}>Celular</Text>
              <TextInput
                style={styles.textInput}
                value={formPhone}
                onChangeText={setFormPhone}
                placeholder="952001122"
                placeholderTextColor="#94A3B8"
                keyboardType="phone-pad"
              />

              <Text style={styles.inputLabel}>Vehículo y placa</Text>
              <TextInput
                style={styles.textInput}
                value={formVehicle}
                onChangeText={setFormVehicle}
                placeholder="Camión 04 (Z4C-230)"
                placeholderTextColor="#94A3B8"
              />

              <Text style={styles.inputLabel}>Código</Text>
              <TextInput
                style={styles.textInput}
                value={formCode}
                onChangeText={setFormCode}
                placeholder="DIST-05"
                placeholderTextColor="#94A3B8"
              />

              <Text style={styles.inputLabel}>Rubros habilitados (seguridad de carga)</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                {[
                  { key: 'WATER' as ProductCategory, label: 'Agua' },
                  { key: 'GAS' as ProductCategory, label: 'Gas GLP (Exclusivo)' },
                  { key: 'BAKERY' as ProductCategory, label: 'Panadería' },
                  { key: 'CLEANING' as ProductCategory, label: 'Limpieza' },
                ].map((cat) => {
                  const isSel = formAllowedCategories.includes(cat.key);
                  return (
                    <TouchableOpacity
                      key={cat.key}
                      style={[
                        styles.categoryOptionBtn,
                        isSel && styles.categoryOptionBtnActive,
                      ]}
                      onPress={() => handleToggleAllowedCategory(cat.key)}
                    >
                      <Text
                        style={[
                          styles.categoryOptionBtnText,
                          isSel && styles.categoryOptionBtnTextActive,
                        ]}
                      >
                        {cat.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {formAllowedCategories.includes('GAS') && (
                <Text style={{ fontSize: 11, color: '#B45309', marginBottom: 10 }}>
                  Por normativa de seguridad, las unidades de Gas GLP solo transportan balones.
                </Text>
              )}

              <Text style={styles.inputLabel}>Capacidad máxima del vehículo (kg)</Text>
              <TextInput
                style={styles.textInput}
                value={formMaxWeightKg}
                onChangeText={setFormMaxWeightKg}
                placeholder="800"
                placeholderTextColor="#94A3B8"
                keyboardType="numeric"
                maxLength={5}
              />

              <Text style={styles.inputLabel}>Estado de la unidad</Text>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
                {(
                  [
                    { key: 'AVAILABLE', label: 'Disponible' },
                    { key: 'ON_ROUTE', label: 'En ruta' },
                    { key: 'MAINTENANCE', label: 'Mantenimiento' },
                  ] as Array<{ key: VehicleAvailabilityStatus; label: string }>
                ).map((st) => (
                  <TouchableOpacity
                    key={st.key}
                    style={[
                      styles.categoryOptionBtn,
                      { flex: 1, alignItems: 'center' },
                      formAvailability === st.key && styles.categoryOptionBtnActive,
                    ]}
                    onPress={() => {
                      hapticSelection();
                      setFormAvailability(st.key);
                    }}
                  >
                    <Text
                      style={[
                        styles.categoryOptionBtnText,
                        formAvailability === st.key && styles.categoryOptionBtnTextActive,
                      ]}
                    >
                      {st.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {!editingDriver && (
                <>
                  <Text style={styles.inputLabel}>Usuario</Text>
                  <TextInput
                    style={styles.textInput}
                    value={formUsername}
                    onChangeText={setFormUsername}
                    placeholder="dist_marco"
                    placeholderTextColor="#94A3B8"
                    autoCapitalize="none"
                  />
                </>
              )}

              <Text style={styles.inputLabel}>Correo de acceso</Text>
              <TextInput
                style={styles.textInput}
                value={formEmail}
                onChangeText={setFormEmail}
                placeholder="chofer@empresa.com"
                placeholderTextColor="#94A3B8"
                keyboardType="email-address"
                autoCapitalize="none"
              />

              <View style={styles.modalButtonsRow}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setIsModalOpen(false)}
                >
                  <Text style={styles.cancelBtnText}>Cancelar</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={handleSaveDriver}
                >
                  <Text style={styles.saveBtnText}>
                    {editingDriver ? 'Guardar Cambios' : 'Registrar Chofer'}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  searchSection: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    backgroundColor: COLORS.surface,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    height: 42,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  filterScrollWrapper: {
    backgroundColor: COLORS.surface,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  filterScrollContent: {
    paddingHorizontal: SPACING.md,
    gap: 8,
  },
  categoryFilterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  categoryFilterChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  categoryFilterChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  categoryFilterChipTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    padding: SPACING.md,
    paddingBottom: 110,
    gap: 12,
  },
  driverCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarEmojiBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  driverName: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  driverCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  driverCodeText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primary,
  },
  driverDot: {
    fontSize: 11,
    color: '#94A3B8',
  },
  driverSpecialtyText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardActionIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.md,
    padding: 10,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  detailItemText: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  contactRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  contactBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    backgroundColor: '#EFF6FF',
    gap: 6,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  whatsappBtn: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  contactBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563EB',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 12,
  },
  emptySubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
  /* Modal */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    padding: SPACING.md,
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    maxHeight: '90%',
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.secondary,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 4,
    marginTop: 6,
  },
  textInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  categoryOptionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  categoryOptionBtnActive: {
    borderColor: COLORS.primary,
    backgroundColor: '#EFF6FF',
  },
  categoryOptionBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  categoryOptionBtnTextActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
  modalButtonsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: TOUCH_TARGET.buttonHeight,
    borderRadius: RADIUS.md,
    backgroundColor: '#F1F5F9',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  saveBtn: {
    flex: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    height: TOUCH_TARGET.buttonHeight,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
