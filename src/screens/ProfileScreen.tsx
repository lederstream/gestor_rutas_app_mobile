import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Modal,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { RootStackParamList } from '../navigation/RootNavigator';
import { useAuth } from '../context/AuthContext';
import { useOrders } from '../context/OrderContext';
import { useCustomers } from '../context/CustomerContext';
import { useProducts } from '../context/ProductContext';
import { COLORS, SPACING, RADIUS, TOUCH_TARGET } from '../utils/constants';
import { formatCurrency } from '../utils/formatters';
import { hapticImpact, hapticSelection } from '../utils/haptics';
import { Header } from '../components/common/Header';
import { LocationPickerModal } from '../components/common/LocationPickerModal';
import { FloatingBottomDock } from '../components/common/FloatingBottomDock';
import { SyncStatusBar } from '../presentation/components/SyncStatusBar';
import { DistrictManagerModal } from '../presentation/components/DistrictManagerModal';
import { useOnboardingTour } from '../presentation/context/OnboardingTourContext';
import { evaluatePasswordStrength } from '../utils/security';
import {
  getSavedDistricts,
  subscribeSavedDistricts,
  addDistrict,
  updateDistrict,
  deleteDistrict,
  resetDefaultDistricts,
} from '../services/districtService';

type Props = NativeStackScreenProps<RootStackParamList, 'ProfileScreen'>;

export const ProfileScreen: React.FC<Props> = ({ navigation }) => {
  const {
    user,
    logout,
    updateProfile,
    updatePassword,
    accounts,
    isFirebaseEnabled,
    emailVerified,
    resendVerificationEmail,
  } = useAuth();
  const {
    orders,
    statistics,
    getStatisticsForUser,
    getOrdersByAuthenticatedUser,
    isOnline,
    isSyncing,
    pendingSyncCount,
    lastSyncAt,
    lastSyncError,
    isCloudConfigured,
    syncNow,
  } = useOrders();
  const { customers, getCustomerById, updateCustomer } = useCustomers();
  const { products } = useProducts();
  const { requestReplayTour } = useOnboardingTour();

  const handleReplayOnboarding = async () => {
    hapticImpact('light');
    await requestReplayTour();
    if (user?.role === 'CLIENT') {
      navigation.navigate('ClientHomeScreen', { tab: 'CATALOG' });
    } else if (user?.role === 'DISTRIBUTOR') {
      navigation.navigate('MapRouteScreen');
    } else {
      navigation.navigate('OrderListScreen');
    }
  };

  // Métricas del usuario actual
  const userStats = useMemo(() => {
    return getStatisticsForUser(user);
  }, [getStatisticsForUser, user, orders]);

  // Estados de Modales
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [isPasswordModalVisible, setIsPasswordModalVisible] = useState(false);
  const [isLogoutModalVisible, setIsLogoutModalVisible] = useState(false);
  const [isMapModalVisible, setIsMapModalVisible] = useState(false);

  // Estados de Formulario de Edición
  const [editName, setEditName] = useState(user?.name || '');
  const [editPhone, setEditPhone] = useState(user?.phone || '');
  const [editEmail, setEditEmail] = useState(user?.email || '');
  const [editVehicleInfo, setEditVehicleInfo] = useState(user?.vehicleInfo || '');
  const [editDriverCode, setEditDriverCode] = useState(user?.driverCode || '');
  const [editAddress, setEditAddress] = useState(user?.deliveryAddress || '');
  const [editReference, setEditReference] = useState(user?.addressReference || '');

  // Estados de Cambio de Contraseña con visibilidad
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);

  // Enfriamiento y estado del envío de correo de verificación
  const [resendCooldownSec, setResendCooldownSec] = useState(0);
  const [hasSentVerificationOnce, setHasSentVerificationOnce] = useState(false);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const timer = setInterval(() => {
      setResendCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldownSec]);

  // Estados de Gestión de Zonas y Distritos (Admin)
  const [districts, setDistricts] = useState<string[]>([]);
  const [isDistrictModalVisible, setIsDistrictModalVisible] = useState(false);
  const [newDistrictInput, setNewDistrictInput] = useState('');
  const [editingDistrictOldName, setEditingDistrictOldName] = useState<string | null>(null);
  const [editingDistrictNewInput, setEditingDistrictNewInput] = useState('');

  const isAdmin = user?.role === 'ADMIN';
  const isDistributor = user?.role === 'DISTRIBUTOR';
  const isClient = user?.role === 'CLIENT';

  // Suscripción en tiempo real a distritos activos
  useEffect(() => {
    return subscribeSavedDistricts(setDistricts);
  }, []);

  // Pedidos asociados al cliente (aislamiento estricto por UID / customerId)
  const clientOrdersCount = orders.filter(
    (o) =>
      Boolean(user?.id && o.userId === user.id) ||
      Boolean(user?.customerId && o.customerId === user.customerId)
  ).length;

  // Conteo reactivo de choferes para el atajo de administración
  const distributorsCount = useMemo(() => {
    return accounts.filter((a) => a.role === 'DISTRIBUTOR').length;
  }, [accounts]);

  const handleOpenEditModal = () => {
    hapticImpact('light');
    setEditName(user?.name || '');
    setEditPhone(user?.phone || '');
    setEditEmail(user?.email || '');
    setEditVehicleInfo(user?.vehicleInfo || '');
    setEditDriverCode(user?.driverCode || '');
    setEditAddress(user?.deliveryAddress || '');
    setEditReference(user?.addressReference || '');
    setIsEditModalVisible(true);
  };

  const handleSaveProfile = async () => {
    if (!editName.trim()) {
      Alert.alert('Nombre Requerido', 'Por favor ingresa tu nombre o razón social.');
      return;
    }
    if (!editPhone.trim()) {
      Alert.alert('Teléfono Requerido', 'El número de teléfono o celular es obligatorio.');
      return;
    }

    const res = await updateProfile({
      name: editName,
      phone: editPhone,
      email: editEmail,
      vehicleInfo: isDistributor ? editVehicleInfo : undefined,
      driverCode: isDistributor ? editDriverCode : undefined,
      deliveryAddress: isClient ? editAddress : undefined,
      addressReference: isClient ? editReference : undefined,
    });

    if (res.success) {
      setIsEditModalVisible(false);
      Alert.alert('Perfil Actualizado', 'Tus datos fueron guardados correctamente.');
    } else {
      Alert.alert('Error', res.error || 'No se pudieron guardar los cambios.');
    }
  };

  const handleSelectGpsLocation = async (coords: { latitude: number; longitude: number }) => {
    setIsMapModalVisible(false);
    hapticImpact('medium');

    const res = await updateProfile({
      latitude: coords.latitude,
      longitude: coords.longitude,
      hasConfirmedPin: true,
    });

    if (user?.customerId) {
      const existing = getCustomerById(user.customerId);
      if (existing) {
        updateCustomer({
          ...existing,
          latitude: coords.latitude,
          longitude: coords.longitude,
        });
      }
    }

    if (res.success) {
      Alert.alert(
        'Ubicación Guardada 🎉',
        'Tu PIN exacto en el mapa ha sido actualizado. El camión de reparto podrá navegar directo a tu local.'
      );
    } else {
      Alert.alert('Error', res.error || 'No se pudo actualizar la ubicación.');
    }
  };

  const handleOpenPasswordModal = () => {
    hapticImpact('light');
    setCurrentPass('');
    setNewPass('');
    setConfirmPass('');
    setShowCurrentPass(false);
    setShowNewPass(false);
    setShowConfirmPass(false);
    setIsPasswordModalVisible(true);
  };

  const handleSavePassword = async () => {
    if (!currentPass.trim() || !newPass.trim() || !confirmPass.trim()) {
      Alert.alert('Campos Incompletos', 'Por favor completa todos los campos de contraseña.');
      return;
    }
    const strength = evaluatePasswordStrength(newPass);
    if (!strength.isValid) {
      Alert.alert(
        'Contraseña débil',
        strength.hint || 'Usa al menos 8 caracteres combinando letras y números.'
      );
      return;
    }
    if (newPass !== confirmPass) {
      Alert.alert('Validación', 'La nueva contraseña y su confirmación no coinciden.');
      return;
    }

    const res = await updatePassword(currentPass, newPass);
    if (res.success) {
      setIsPasswordModalVisible(false);
      Alert.alert('Contraseña Actualizada', 'Tu nueva clave de acceso ya está activa.');
    } else {
      Alert.alert('Error', res.error || 'Contraseña actual incorrecta.');
    }
  };

  // Manejadores CRUD de Distritos y Cobertura (Admin)
  const handleOpenDistrictsModal = async () => {
    hapticImpact('light');
    const list = await getSavedDistricts();
    setDistricts(list);
    setNewDistrictInput('');
    setEditingDistrictOldName(null);
    setIsDistrictModalVisible(true);
  };

  const handleAddDistrictAction = async () => {
    const res = await addDistrict(newDistrictInput);
    if (!res.success) {
      Alert.alert('Aviso', res.error || 'No se pudo agregar el distrito.');
      return;
    }
    setDistricts(res.districts);
    setNewDistrictInput('');
    hapticImpact('medium');
  };

  const handleStartEditDistrict = (distName: string) => {
    hapticImpact('light');
    setEditingDistrictOldName(distName);
    setEditingDistrictNewInput(distName);
  };

  const handleSaveEditDistrict = async () => {
    if (!editingDistrictOldName) return;
    const res = await updateDistrict(editingDistrictOldName, editingDistrictNewInput);
    if (!res.success) {
      Alert.alert('Aviso', res.error || 'No se pudo actualizar el distrito.');
      return;
    }
    setDistricts(res.districts);
    setEditingDistrictOldName(null);
    setEditingDistrictNewInput('');
    hapticImpact('medium');
  };

  const handleDeleteDistrictAction = (distName: string) => {
    Alert.alert(
      'Eliminar Zona de Cobertura',
      `¿Deseas retirar "${distName}" de la lista de distritos autorizados en Tacna?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Sí, Eliminar',
          style: 'destructive',
          onPress: async () => {
            const res = await deleteDistrict(distName);
            if (!res.success) {
              Alert.alert('Aviso', res.error || 'No se pudo eliminar el distrito.');
              return;
            }
            setDistricts(res.districts);
            hapticImpact('medium');
          },
        },
      ]
    );
  };

  const handleResetDistrictsAction = () => {
    Alert.alert(
      'Restablecer Cobertura Tacna',
      '¿Deseas restaurar la lista original de distritos de Tacna?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Restablecer',
          onPress: async () => {
            const list = await resetDefaultDistricts();
            setDistricts(list);
            hapticImpact('medium');
          },
        },
      ]
    );
  };

  const handleConfirmLogout = async () => {
    setIsLogoutModalVisible(false);
    await logout();
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.surface} />

      <Header
        title={isAdmin ? 'Menú' : 'Mi Perfil'}
        subtitle={isAdmin ? 'Administración y cuenta' : 'Cuenta y preferencias'}
        showBackButton={false}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 120 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Cabecera compacta de usuario (identidad + contacto integrado) */}
        <View style={styles.userCardCompact}>
          <View
            style={[
              styles.avatarBoxCompact,
              isAdmin
                ? styles.avatarAdmin
                : isDistributor
                ? styles.avatarDist
                : styles.avatarClient,
            ]}
          >
            <Ionicons
              name={
                isAdmin
                  ? 'shield-checkmark'
                  : isDistributor
                  ? 'bicycle'
                  : 'person'
              }
              size={24}
              color={
                isAdmin ? '#7C3AED' : isDistributor ? '#0284C7' : '#059669'
              }
            />
          </View>

          <View style={styles.userMetaCol}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={styles.userNameCompact} numberOfLines={1}>
                {user?.name || 'Usuario'}
              </Text>
              <View
                style={[
                  styles.roleBadgeCompact,
                  { marginTop: 0 },
                  isAdmin
                    ? styles.roleBadgeAdmin
                    : isDistributor
                    ? styles.roleBadgeDist
                    : styles.roleBadgeClient,
                ]}
              >
                <Text
                  style={[
                    styles.roleBadgeTextCompact,
                    isAdmin
                      ? styles.roleBadgeTextAdmin
                      : isDistributor
                      ? styles.roleBadgeTextDist
                      : styles.roleBadgeTextClient,
                  ]}
                >
                  {isAdmin ? 'ADMIN' : isDistributor ? 'REPARTO' : 'CLIENTE'}
                </Text>
              </View>
            </View>

            <Text style={styles.userUsernameCompact} numberOfLines={1}>
              {user?.email || `@${user?.username || 'usuario'}`}
            </Text>
            {user?.phone ? (
              <Text style={styles.userUsernameCompact} numberOfLines={1}>
                {user.phone} • {user.district || 'Tacna'}
              </Text>
            ) : null}
          </View>

          <TouchableOpacity
            style={styles.editProfileBtnCompact}
            onPress={handleOpenEditModal}
            activeOpacity={0.8}
          >
            <Ionicons name="create-outline" size={14} color={COLORS.primary} />
            <Text style={styles.editProfileBtnTextCompact}>Editar</Text>
          </TouchableOpacity>
        </View>

        {/* Bloque exclusivo ADMIN: Administración operativa */}
        {isAdmin && (
          <View style={styles.card}>
            <Text style={styles.cardHeaderTitle}>Administración</Text>

            <TouchableOpacity
              style={styles.actionRowBtn}
              onPress={() => {
                hapticImpact('light');
                navigation.navigate('DriverListScreen');
              }}
              activeOpacity={0.7}
            >
              <View style={[styles.actionRowIcon, { backgroundColor: '#EFF6FF' }]}>
                <Ionicons name="people" size={18} color={COLORS.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.actionRowTitle}>Flota y conductores</Text>
                <Text style={styles.actionRowSub}>
                  {distributorsCount} {distributorsCount === 1 ? 'conductor activo' : 'conductores activos'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>

            <View style={styles.infoDivider} />

            <TouchableOpacity
              style={styles.actionRowBtn}
              onPress={handleOpenDistrictsModal}
              activeOpacity={0.7}
            >
              <View style={[styles.actionRowIcon, { backgroundColor: '#ECFDF5' }]}>
                <Ionicons name="map" size={18} color="#059669" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.actionRowTitle}>Zonas y distritos</Text>
                <Text style={styles.actionRowSub}>
                  {districts.length} {districts.length === 1 ? 'zona de cobertura' : 'zonas de cobertura'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>

            <View style={styles.infoDivider} />

            <TouchableOpacity
              style={styles.actionRowBtn}
              onPress={() => {
                hapticImpact('light');
                navigation.navigate('RouteSummaryModalOrScreen');
              }}
              activeOpacity={0.7}
            >
              <View style={[styles.actionRowIcon, { backgroundColor: '#FEF3C7' }]}>
                <Ionicons name="cash-outline" size={18} color="#D97706" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.actionRowTitle}>Liquidación y carga</Text>
                <Text style={styles.actionRowSub}>
                  Recaudado hoy: {formatCurrency(statistics.totalRevenue)}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>

            <View style={styles.infoDivider} />

            <TouchableOpacity
              style={styles.actionRowBtn}
              onPress={() => {
                hapticImpact('light');
                navigation.navigate('AnalyticsDashboardScreen');
              }}
              activeOpacity={0.7}
            >
              <View style={[styles.actionRowIcon, { backgroundColor: '#EDE9FE' }]}>
                <Ionicons name="analytics-outline" size={18} color="#7C3AED" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.actionRowTitle}>Analítica y simulador</Text>
                <Text style={styles.actionRowSub}>
                  Embudo, horarios, productos y 100 clientes demo
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          </View>
        )}

        {/* Datos según rol */}
        {isDistributor && (
          <>
            <View style={styles.card}>
              <Text style={styles.cardHeaderTitle}>Unidad de Distribución Especializada</Text>

              <View style={styles.infoRow}>
                <View style={[styles.iconSquare, { backgroundColor: '#F0FDF4' }]}>
                  <Ionicons name="cube-outline" size={18} color={COLORS.success} />
                </View>
                <View style={styles.infoCol}>
                  <Text style={styles.infoLabel}>Rubro / Especialidad</Text>
                  <Text style={styles.infoValue}>
                    {user?.specialtyLabel ||
                      (user?.specialtyCategory === 'GAS'
                        ? 'Distribuidor de Gas GLP'
                        : user?.specialtyCategory === 'BAKERY'
                        ? 'Distribuidora de Panadería'
                        : user?.specialtyCategory === 'CLEANING'
                        ? 'Distribuidor de Productos de Limpieza'
                        : 'Distribuidor de Agua Purificada')}
                  </Text>
                </View>
              </View>

              <View style={styles.infoDivider} />

              <View style={styles.infoRow}>
                <View style={[styles.iconSquare, { backgroundColor: '#F0FDF4' }]}>
                  <Ionicons name="car-outline" size={18} color={COLORS.success} />
                </View>
                <View style={styles.infoCol}>
                  <Text style={styles.infoLabel}>Vehículo / Placa</Text>
                  <Text style={styles.infoValue}>
                    {user?.vehicleInfo || 'Camión 02 (Placa BZ-492)'}
                  </Text>
                </View>
              </View>

              <View style={styles.infoDivider} />

              <View style={styles.infoRow}>
                <View style={[styles.iconSquare, { backgroundColor: '#F0FDF4' }]}>
                  <Ionicons name="id-card-outline" size={18} color={COLORS.success} />
                </View>
                <View style={styles.infoCol}>
                  <Text style={styles.infoLabel}>Código de Distribuidor</Text>
                  <Text style={styles.infoValue}>{user?.driverCode || 'DIST-01'}</Text>
                </View>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardHeaderTitle}>Rendimiento de Hoy</Text>

              <View style={styles.statsGrid}>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>{userStats.deliveredOrders}</Text>
                  <Text style={styles.statLabel}>Entregas Listas</Text>
                </View>

                <View style={styles.statBox}>
                  <Text style={[styles.statNumber, { color: COLORS.statusInTransit }]}>
                    {userStats.inTransitOrders + userStats.pendingOrders}
                  </Text>
                  <Text style={styles.statLabel}>Por Entregar</Text>
                </View>

                <View style={styles.statBox}>
                  <Text style={[styles.statNumber, { color: COLORS.primary }]}>
                    {formatCurrency(userStats.totalRevenue)}
                  </Text>
                  <Text style={styles.statLabel}>Recaudado</Text>
                </View>
              </View>
            </View>
          </>
        )}

        {isClient && (
          <View style={styles.card}>
            <Text style={styles.cardHeaderTitle}>Dirección de entrega</Text>

            <View style={styles.infoRow}>
              <View style={[styles.iconSquare, { backgroundColor: '#ECFDF5' }]}>
                <Ionicons name="business-outline" size={18} color="#059669" />
              </View>
              <View style={styles.infoCol}>
                <Text style={styles.infoLabel}>Dirección de tu Local / Negocio</Text>
                <Text style={styles.infoValue}>
                  {user?.deliveryAddress || 'Av. Bolognesi 845'}
                </Text>
              </View>
            </View>

            {user?.addressReference && (
              <>
                <View style={styles.infoDivider} />
                <View style={styles.infoRow}>
                  <View style={[styles.iconSquare, { backgroundColor: '#ECFDF5' }]}>
                    <Ionicons name="compass-outline" size={18} color="#059669" />
                  </View>
                  <View style={styles.infoCol}>
                    <Text style={styles.infoLabel}>Referencia de Llegada</Text>
                    <Text style={styles.infoValue}>{user.addressReference}</Text>
                  </View>
                </View>
              </>
            )}

            <View style={styles.infoDivider} />

            {/* Fila de Ubicación GPS para la Hoja de Ruta */}
            <View style={styles.infoRow}>
              <View style={[styles.iconSquare, { backgroundColor: '#ECFDF5' }]}>
                <Ionicons name="navigate-circle-outline" size={18} color="#059669" />
              </View>
              <View style={styles.infoCol}>
                <Text style={styles.infoLabel}>Punto GPS en el Mapa</Text>
                <Text style={styles.infoValue}>
                  {user?.latitude && user?.longitude
                    ? `${user.latitude.toFixed(4)}, ${user.longitude.toFixed(4)}`
                    : 'Aún no has fijado tu PIN GPS'}
                </Text>
              </View>
              <View
                style={[
                  styles.gpsStatusPill,
                  user?.latitude ? styles.gpsStatusPillActive : styles.gpsStatusPillInactive,
                ]}
              >
                <Text
                  style={[
                    styles.gpsStatusPillText,
                    user?.latitude
                      ? styles.gpsStatusPillTextActive
                      : styles.gpsStatusPillTextInactive,
                  ]}
                >
                  {user?.latitude ? 'Listo' : 'Pendiente'}
                </Text>
              </View>
            </View>

            {/* Botón interactivo para fijar/editar PIN GPS en mapa */}
            <TouchableOpacity
              style={styles.gpsPickerBtn}
              onPress={() => {
                hapticImpact('light');
                setIsMapModalVisible(true);
              }}
              activeOpacity={0.85}
            >
              <Ionicons name="map-outline" size={16} color="#059669" />
              <Text style={styles.gpsPickerBtnText}>
                {user?.latitude ? 'Mover o Ajustar PIN en el Mapa' : 'Fijar Ubicación Exacta en el Mapa'}
              </Text>
            </TouchableOpacity>

            <View style={styles.infoDivider} />

            <View style={styles.statsGrid}>
              <View style={styles.statBox}>
                <Text style={styles.statNumber}>{clientOrdersCount}</Text>
                <Text style={styles.statLabel}>Pedidos Realizados</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statNumber, { color: COLORS.success }]}>Activo</Text>
                <Text style={styles.statLabel}>Estado de Cuenta</Text>
              </View>
            </View>
          </View>
        )}

        {/* Bloque unificado de Cuenta y Preferencias (todos los roles) */}
        <View style={styles.card}>
          <Text style={styles.cardHeaderTitle}>Cuenta y preferencias</Text>

          {isFirebaseEnabled && !emailVerified && (
            <View
              style={{
                backgroundColor: '#FFFBEB',
                borderWidth: 1,
                borderColor: '#FDE68A',
                borderRadius: RADIUS.md,
                padding: 10,
                marginBottom: 10,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <Ionicons name="mail-unread-outline" size={16} color="#B45309" />
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#92400E', flex: 1 }}>
                  Confirma tu correo electrónico
                </Text>
              </View>
              <Text style={{ fontSize: 11.5, color: '#B45309', marginBottom: 8 }}>
                Abre el enlace que enviamos a tu bandeja. Se validará automáticamente al volver.
              </Text>
              <TouchableOpacity
                style={{
                  alignSelf: 'flex-start',
                  backgroundColor: resendCooldownSec > 0 ? '#FDE68A' : '#D97706',
                  paddingHorizontal: 11,
                  paddingVertical: 6,
                  borderRadius: RADIUS.sm,
                }}
                disabled={resendCooldownSec > 0}
                onPress={async () => {
                  const res = await resendVerificationEmail();
                  if (res.success) {
                    setHasSentVerificationOnce(true);
                    setResendCooldownSec(60);
                  }
                  Alert.alert(
                    res.success ? 'Enlace enviado' : 'Aviso',
                    res.success
                      ? 'Revisa tu correo. Al abrir el enlace y volver aquí, se confirmará automáticamente.'
                      : res.error || 'No se pudo enviar el enlace.'
                  );
                }}
              >
                <Text
                  style={{
                    color: resendCooldownSec > 0 ? '#92400E' : '#FFFFFF',
                    fontSize: 11.5,
                    fontWeight: '700',
                  }}
                >
                  {resendCooldownSec > 0
                    ? `Reenviar en ${resendCooldownSec}s`
                    : hasSentVerificationOnce
                    ? 'Reenviar correo'
                    : 'Verificar correo'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          <SyncStatusBar
            isOnline={isOnline}
            isSyncing={isSyncing}
            pendingCount={pendingSyncCount}
            lastSyncAt={lastSyncAt}
            lastSyncError={lastSyncError}
            isCloudConfigured={isCloudConfigured}
            onSyncPress={() => syncNow(true)}
            hideWhenSynced={isClient}
          />

          <TouchableOpacity
            style={styles.actionRowBtn}
            onPress={handleReplayOnboarding}
            activeOpacity={0.7}
          >
            <View style={[styles.actionRowIcon, { backgroundColor: '#FEF3C7' }]}>
              <Ionicons name="compass-outline" size={18} color="#D97706" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.actionRowTitle}>Guía interactiva</Text>
              <Text style={styles.actionRowSub}>Ver recorrido paso a paso</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>

          <View style={styles.infoDivider} />

          <TouchableOpacity
            style={styles.actionRowBtn}
            onPress={handleOpenPasswordModal}
            activeOpacity={0.7}
          >
            <View style={styles.actionRowIcon}>
              <Ionicons name="key-outline" size={18} color={COLORS.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.actionRowTitle}>Cambiar contraseña</Text>
              <Text style={styles.actionRowSub}>Actualizar clave de acceso</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>
        </View>

        {/* CIERRE DE SESIÓN */}
        <TouchableOpacity
          style={styles.logoutButton}
          onPress={() => {
            hapticImpact('light');
            setIsLogoutModalVisible(true);
          }}
          activeOpacity={0.85}
        >
          <Ionicons name="log-out-outline" size={20} color="#DC2626" />
          <Text style={styles.logoutButtonText}>Cerrar sesión</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Navegación Flotante en Burbujas para Distribuidor y Administrador */}
      <FloatingBottomDock activeTab="PROFILE" navigation={navigation} />

      {/* MODAL: EDITAR INFORMACIÓN DE PERFIL */}
      <Modal
        visible={isEditModalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setIsEditModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCardLarge}>
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={styles.modalTitle}>Editar Mi Perfil</Text>
                <Text style={styles.modalSubtitle}>Actualiza tus datos de contacto</Text>
              </View>
              <TouchableOpacity onPress={() => setIsEditModalVisible(false)}>
                <Ionicons name="close-circle" size={24} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
              <Text style={styles.inputLabel}>Nombre o negocio</Text>
              <TextInput
                style={styles.textInput}
                value={editName}
                onChangeText={setEditName}
                placeholder="Tu nombre"
                placeholderTextColor={COLORS.textMuted}
              />

              <Text style={styles.inputLabel}>Celular</Text>
              <TextInput
                style={styles.textInput}
                value={editPhone}
                onChangeText={setEditPhone}
                placeholder="987111222"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="phone-pad"
              />

              <Text style={styles.inputLabel}>Correo</Text>
              <TextInput
                style={styles.textInput}
                value={editEmail}
                onChangeText={setEditEmail}
                placeholder="usuario@correo.com"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
              />

              {isDistributor && (
                <>
                  <Text style={styles.inputLabel}>Vehículo y placa</Text>
                  <TextInput
                    style={styles.textInput}
                    value={editVehicleInfo}
                    onChangeText={setEditVehicleInfo}
                    placeholder="Camión 02 (BZ-492)"
                    placeholderTextColor={COLORS.textMuted}
                  />

                  <Text style={styles.inputLabel}>Código</Text>
                  <TextInput
                    style={styles.textInput}
                    value={editDriverCode}
                    onChangeText={setEditDriverCode}
                    placeholder="DIST-01"
                    placeholderTextColor={COLORS.textMuted}
                  />
                </>
              )}

              {isClient && (
                <>
                  <Text style={styles.inputLabel}>Dirección</Text>
                  <TextInput
                    style={styles.textInput}
                    value={editAddress}
                    onChangeText={setEditAddress}
                    placeholder="Av. Bolognesi 845"
                    placeholderTextColor={COLORS.textMuted}
                  />

                  <Text style={styles.inputLabel}>Referencia</Text>
                  <TextInput
                    style={styles.textInput}
                    value={editReference}
                    onChangeText={setEditReference}
                    placeholder="Frente al mercado, portón negro"
                    placeholderTextColor={COLORS.textMuted}
                  />
                </>
              )}
            </ScrollView>

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.cancelModalBtn}
                onPress={() => setIsEditModalVisible(false)}
              >
                <Text style={styles.cancelModalBtnText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.saveModalBtn}
                onPress={handleSaveProfile}
              >
                <Text style={styles.saveModalBtnText}>Guardar Cambios</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL: CAMBIAR CONTRASEÑA */}
      <Modal
        visible={isPasswordModalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setIsPasswordModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={styles.modalTitle}>Cambiar contraseña</Text>
              </View>
              <TouchableOpacity onPress={() => setIsPasswordModalVisible(false)}>
                <Ionicons name="close-circle" size={24} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={styles.inputLabel}>Contraseña actual</Text>
            <View style={styles.passwordInputWrapper}>
              <TextInput
                style={styles.passwordInput}
                value={currentPass}
                onChangeText={setCurrentPass}
                placeholder="Tu contraseña actual"
                placeholderTextColor={COLORS.textMuted}
                secureTextEntry={!showCurrentPass}
                autoCapitalize="none"
              />
              <TouchableOpacity
                style={styles.passwordEyeBtn}
                onPress={() => setShowCurrentPass(!showCurrentPass)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={showCurrentPass ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={COLORS.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <Text style={styles.inputLabel}>Nueva Contraseña</Text>
            <View style={styles.passwordInputWrapper}>
              <TextInput
                style={styles.passwordInput}
                value={newPass}
                onChangeText={setNewPass}
                placeholder="Mínimo 8 caracteres (letras y números)"
                placeholderTextColor={COLORS.textMuted}
                secureTextEntry={!showNewPass}
                autoCapitalize="none"
                maxLength={64}
              />
              <TouchableOpacity
                style={styles.passwordEyeBtn}
                onPress={() => setShowNewPass(!showNewPass)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={showNewPass ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={COLORS.textSecondary}
                />
              </TouchableOpacity>
            </View>
            {newPass.length > 0 && (() => {
              const strength = evaluatePasswordStrength(newPass);
              return (
                <View style={{ marginTop: 6, marginBottom: 4 }}>
                  <View style={{ flexDirection: 'row', gap: 5, marginBottom: 4 }}>
                    {[1, 2, 3].map((level) => (
                      <View
                        key={level}
                        style={{
                          flex: 1,
                          height: 4,
                          borderRadius: 2,
                          backgroundColor: strength.score >= level ? strength.color : '#E2E8F0',
                        }}
                      />
                    ))}
                  </View>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: strength.color }}>
                    Seguridad: {strength.label}
                    {strength.hint ? ` · ${strength.hint}` : ''}
                  </Text>
                </View>
              );
            })()}

            <Text style={styles.inputLabel}>Confirmar Nueva Contraseña</Text>
            <View style={styles.passwordInputWrapper}>
              <TextInput
                style={styles.passwordInput}
                value={confirmPass}
                onChangeText={setConfirmPass}
                placeholder="Repite tu nueva contraseña"
                placeholderTextColor={COLORS.textMuted}
                secureTextEntry={!showConfirmPass}
                autoCapitalize="none"
                maxLength={64}
              />
              <TouchableOpacity
                style={styles.passwordEyeBtn}
                onPress={() => setShowConfirmPass(!showConfirmPass)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={showConfirmPass ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={COLORS.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.cancelModalBtn}
                onPress={() => setIsPasswordModalVisible(false)}
              >
                <Text style={styles.cancelModalBtnText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.saveModalBtn}
                onPress={handleSavePassword}
              >
                <Text style={styles.saveModalBtnText}>Actualizar Clave</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal modular de gestión de zonas y distritos de Tacna (Admin) */}
      <DistrictManagerModal
        visible={isDistrictModalVisible}
        districts={districts}
        newDistrictInput={newDistrictInput}
        editingDistrictOldName={editingDistrictOldName}
        editingDistrictNewInput={editingDistrictNewInput}
        onChangeNewDistrict={setNewDistrictInput}
        onChangeEditingDistrict={setEditingDistrictNewInput}
        onAddDistrict={handleAddDistrictAction}
        onStartEdit={handleStartEditDistrict}
        onSaveEdit={handleSaveEditDistrict}
        onCancelEdit={() => setEditingDistrictOldName(null)}
        onDeleteDistrict={handleDeleteDistrictAction}
        onResetDefault={handleResetDistrictsAction}
        onClose={() => setIsDistrictModalVisible(false)}
      />

      {/* MODAL: CONFIRMACIÓN DE CIERRE DE SESIÓN */}
      <Modal
        visible={isLogoutModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsLogoutModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.logoutModalCard}>
            <View style={styles.logoutModalIconBox}>
              <Ionicons name="log-out-outline" size={32} color={COLORS.danger} />
            </View>
            <Text style={styles.logoutModalTitle}>¿Cerrar sesión?</Text>
            <Text style={styles.logoutModalDesc}>
              Saldrás de la cuenta de {user?.name || 'usuario'}.
              {pendingSyncCount > 0
                ? `\n\nAtención: tienes ${pendingSyncCount} ${pendingSyncCount === 1 ? 'pedido pendiente' : 'pedidos pendientes'} por subir. Permanecerán guardados en este equipo hasta que te reconectes.`
                : ''}
            </Text>

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.cancelModalBtn}
                onPress={() => setIsLogoutModalVisible(false)}
              >
                <Text style={styles.cancelModalBtnText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.saveModalBtn, { backgroundColor: COLORS.danger }]}
                onPress={handleConfirmLogout}
              >
                <Text style={styles.saveModalBtnText}>Sí, Salir</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL: SELECCIÓN DE COORDENADAS GPS EN EL MAPA ESRI */}
      <LocationPickerModal
        visible={isMapModalVisible}
        onClose={() => setIsMapModalVisible(false)}
        onSelectLocation={handleSelectGpsLocation}
        initialLatitude={user?.latitude || -18.0139}
        initialLongitude={user?.longitude || -70.2519}
        title="Fijar tu Ubicación de Entrega"
        subtitle="Mueve el pin sobre el mapa para que el distribuidor llegue exacto"
        addressHint={user?.deliveryAddress}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    padding: SPACING.md,
    paddingBottom: 40,
  },
  userCardCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  avatarBoxCompact: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarAdmin: {
    backgroundColor: '#F3E8FF',
    borderWidth: 2,
    borderColor: '#C084FC',
  },
  avatarDist: {
    backgroundColor: '#E0F2FE',
    borderWidth: 2,
    borderColor: '#38BDF8',
  },
  avatarClient: {
    backgroundColor: '#ECFDF5',
    borderWidth: 2,
    borderColor: '#6EE7B7',
  },
  avatarEmojiCompact: {
    fontSize: 26,
  },
  userMetaCol: {
    flex: 1,
    justifyContent: 'center',
  },
  userNameCompact: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  userUsernameCompact: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  roleBadgeCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  roleBadgeAdmin: {
    backgroundColor: '#F3E8FF',
  },
  roleBadgeDist: {
    backgroundColor: '#E0F2FE',
  },
  roleBadgeClient: {
    backgroundColor: '#ECFDF5',
  },
  roleBadgeTextCompact: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  roleBadgeTextAdmin: {
    color: '#6B21A8',
  },
  roleBadgeTextDist: {
    color: '#0369A1',
  },
  roleBadgeTextClient: {
    color: '#047857',
  },
  editProfileBtnCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  editProfileBtnTextCompact: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeaderTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: SPACING.md,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconSquare: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md,
  },
  infoCol: {
    flex: 1,
  },
  infoLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  infoDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: SPACING.sm,
  },
  gpsStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  gpsStatusPillActive: {
    backgroundColor: '#ECFDF5',
  },
  gpsStatusPillInactive: {
    backgroundColor: '#FEF3C7',
  },
  gpsStatusPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  gpsStatusPillTextActive: {
    color: '#059669',
  },
  gpsStatusPillTextInactive: {
    color: '#D97706',
  },
  gpsPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: RADIUS.md,
    paddingVertical: 10,
    marginTop: 10,
    marginBottom: 4,
  },
  gpsPickerBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#059669',
  },
  statsGrid: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: 6,
  },
  statBox: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.sm,
    padding: SPACING.sm,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statNumber: {
    fontSize: 17,
    fontWeight: '900',
    color: COLORS.textPrimary,
  },
  statLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
    textAlign: 'center',
  },
  actionRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  actionRowIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRowTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  actionRowSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#FECACA',
    borderRadius: RADIUS.md,
    height: TOUCH_TARGET.buttonHeight,
    marginTop: SPACING.sm,
  },
  logoutButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#DC2626',
  },
  /* Modal Styles */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    width: '100%',
    maxWidth: 360,
  },
  modalCardLarge: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    width: '100%',
    maxWidth: 380,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  modalSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 10,
    marginBottom: 4,
  },
  textInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  modalActionsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.lg,
  },
  cancelModalBtn: {
    flex: 1,
    height: 44,
    backgroundColor: '#F1F5F9',
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelModalBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  saveModalBtn: {
    flex: 1.3,
    height: 44,
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveModalBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  logoutModalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
  },
  logoutModalIconBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  logoutModalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  logoutModalDesc: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: SPACING.md,
  },
  passwordInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
  },
  passwordInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  passwordEyeBtn: {
    padding: 6,
  },
  districtChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  districtChipBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  districtChipBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  addDistrictInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  addDistrictTextInput: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  addDistrictActionBtn: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  districtItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 6,
  },
  districtItemText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  districtActionIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editDistrictTextInput: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  saveEditDistrictBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: COLORS.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelEditDistrictBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  districtsModalBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  resetDistrictsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: RADIUS.sm,
    backgroundColor: '#F1F5F9',
  },
  resetDistrictsBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  closeDistrictsModalBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: RADIUS.sm,
  },
  closeDistrictsModalBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
