import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StatusBar,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useCustomers } from '../context/CustomerContext';
import { CustomerType } from '../models/Customer';
import {
  COLORS,
  SPACING,
  RADIUS,
  TOUCH_TARGET,
  AVAILABLE_DISTRICTS,
  DISTRICT_COORDINATES,
} from '../utils/constants';
import { CustomInput } from '../components/common/CustomInput';
import { subscribeSavedDistricts } from '../services/districtService';
import { FirestoreCatalogService } from '../infrastructure/services/firestoreCatalogService';
import { evaluatePasswordStrength } from '../utils/security';
import { hapticImpact, hapticSelection, hapticNotification } from '../utils/haptics';

export const LoginScreen: React.FC = () => {
  const { login, registerWithEmail, resetPassword } = useAuth();
  const { addCustomer } = useCustomers();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loginErrors, setLoginErrors] = useState<{ identifier?: string; password?: string }>({});
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState<number>(0);

  // Estados del Modal de Recuperación de Contraseña
  const [isResetModalVisible, setIsResetModalVisible] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [isResetSubmitting, setIsResetSubmitting] = useState(false);

  // Estados del Modal de Registro de Clientes
  const [isRegisterModalVisible, setIsRegisterModalVisible] = useState(false);
  const [availableDistricts, setAvailableDistricts] = useState<string[]>(AVAILABLE_DISTRICTS);
  const [isDistrictModalOpen, setIsDistrictModalOpen] = useState(false);
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regCustomerType, setRegCustomerType] = useState<CustomerType>('B2C');
  const [regPhone, setRegPhone] = useState('');
  const [regDistrict, setRegDistrict] = useState(AVAILABLE_DISTRICTS[0]);
  const [regAddress, setRegAddress] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regErrors, setRegErrors] = useState<Record<string, string>>({});
  const [isRegSubmitting, setIsRegSubmitting] = useState(false);

  // Suscripción en tiempo real a distritos configurados por el Administrador
  useEffect(() => {
    return subscribeSavedDistricts((dists) => {
      if (dists && dists.length > 0) {
        setAvailableDistricts(dists);
        setRegDistrict((prev) => (dists.includes(prev) ? prev : dists[0]));
      }
    });
  }, []);

  const handleRegisterClient = async () => {
    const cleanPhone = regPhone.replace(/\D/g, '');
    const cleanEmail = regEmail.trim().toLowerCase();
    const errs: Record<string, string> = {};
    if (!regName.trim()) errs.name = 'Ingresa tu nombre o razón social';
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errs.email = 'Ingresa un correo electrónico válido';
    }
    if (!cleanPhone || cleanPhone.length !== 9) {
      errs.phone = 'Ingresa un celular válido de 9 dígitos';
    }
    if (!regDistrict.trim()) errs.district = 'Selecciona tu distrito en Tacna';
    if (!regAddress.trim()) errs.address = 'Indica tu dirección exacta';
    const passStrength = evaluatePasswordStrength(regPassword);
    if (!passStrength.isValid) {
      errs.password = passStrength.hint || 'Usa al menos 8 caracteres con letras y números';
    } else if (regPassword !== regConfirmPassword) {
      errs.confirmPassword = 'Las contraseñas no coinciden';
    }

    if (Object.keys(errs).length > 0) {
      setRegErrors(errs);
      hapticNotification('error');
      return;
    }

    setRegErrors({});
    setIsRegSubmitting(true);
    hapticImpact('medium');

    try {
      const coords = DISTRICT_COORDINATES[regDistrict] || {
        latitude: -18.0139,
        longitude: -70.2519,
      };

      // 1. Crear ficha de cliente local
      const newCustomer = addCustomer({
        name: regName.trim(),
        phone: cleanPhone,
        deliveryAddress: regAddress.trim(),
        district: regDistrict.trim(),
        customerType: regCustomerType,
        latitude: coords.latitude,
        longitude: coords.longitude,
      });

      // 2. Registrar cuenta de cliente en Firebase Authentication (rol CLIENT fijo)
      const res = await registerWithEmail({
        email: cleanEmail,
        password: regPassword.trim(),
        name: regName.trim(),
        phone: cleanPhone,
        customerId: newCustomer.id,
        deliveryAddress: regAddress.trim(),
        district: regDistrict.trim(),
        latitude: coords.latitude,
        longitude: coords.longitude,
        hasConfirmedPin: false,
      });

      if (!res.success) {
        setRegErrors({ email: res.error || 'No se pudo completar el registro.' });
        return;
      }

      if (res.user?.id) {
        FirestoreCatalogService.upsertCustomer(newCustomer, res.user.id).catch(() => {});
      }

      setIsRegisterModalVisible(false);
      hapticNotification('success');
      Alert.alert(
        'Cuenta creada',
        `¡Bienvenido, ${regName.trim()}! Ya puedes hacer tus pedidos.`
      );
    } catch {
      Alert.alert('Error', 'No se pudo completar el registro de la cuenta.');
    } finally {
      setIsRegSubmitting(false);
    }
  };

  const handleLogin = async () => {
    setErrorMessage(null);

    const now = Date.now();
    if (cooldownUntil > now) {
      const secs = Math.ceil((cooldownUntil - now) / 1000);
      setErrorMessage(`Espera ${secs}s antes de intentar nuevamente.`);
      hapticNotification('warning');
      return;
    }

    const fieldErrs: { identifier?: string; password?: string } = {};

    if (!identifier.trim()) {
      fieldErrs.identifier = 'Ingresa tu correo electrónico registrado.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier.trim())) {
      fieldErrs.identifier = 'Ingresa un correo electrónico válido.';
    }
    if (!password.trim()) {
      fieldErrs.password = 'Ingresa tu contraseña de acceso.';
    }

    if (Object.keys(fieldErrs).length > 0) {
      setLoginErrors(fieldErrs);
      hapticNotification('error');
      return;
    }

    setLoginErrors({});
    setIsLoading(true);
    hapticImpact('light');

    try {
      const result = await login(identifier, password);
      if (!result.success) {
        const nextFails = failedAttempts + 1;
        setFailedAttempts(nextFails);
        if (nextFails >= 5) {
          setCooldownUntil(Date.now() + 15000);
          setFailedAttempts(0);
          setErrorMessage('Demasiados intentos fallidos. Espera 15 segundos.');
        } else {
          setErrorMessage(result.error || 'Credenciales incorrectas.');
        }
      } else {
        setFailedAttempts(0);
        setCooldownUntil(0);
      }
    } catch {
      setErrorMessage('Ocurrió un error inesperado al iniciar sesión.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenResetModal = () => {
    hapticImpact('light');
    setResetEmail(identifier.trim());
    setResetError(null);
    setIsResetModalVisible(true);
  };

  const handleSendPasswordReset = async () => {
    const clean = resetEmail.trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setResetError('Ingresa un correo electrónico válido.');
      hapticNotification('error');
      return;
    }

    setResetError(null);
    setIsResetSubmitting(true);
    try {
      const res = await resetPassword(clean);
      if (res.success) {
        setIsResetModalVisible(false);
        Alert.alert(
          'Revisa tu correo',
          'Si el correo está registrado, recibirás un enlace para crear una nueva contraseña.'
        );
      } else {
        setResetError(res.error || 'No se pudo enviar el enlace.');
      }
    } finally {
      setIsResetSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Hero Branding */}
          <View style={styles.brandHero}>
            <View style={styles.logoCircle}>
              <Ionicons name="cube" size={38} color={COLORS.primary} />
            </View>
            <Text style={styles.appName}>Gestor de Rutas</Text>
            <Text style={styles.appTagline}>
              Pedidos y entregas en un solo lugar
            </Text>
          </View>

          {/* Tarjeta Principal de Inicio de Sesión */}
          <View style={styles.loginCard}>
            <Text style={styles.cardHeaderTitle}>Iniciar Sesión</Text>

            {/* Mensaje de Error si aplica */}
            {errorMessage && (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle" size={18} color={COLORS.danger} />
                <Text style={styles.errorBannerText}>{errorMessage}</Text>
              </View>
            )}

            {/* Campo: Correo Electrónico */}
            <Text style={styles.inputLabel}>Correo</Text>
            <View
              style={[
                styles.inputWrapper,
                loginErrors.identifier ? styles.inputWrapperError : undefined,
              ]}
            >
              <Ionicons
                name="mail-outline"
                size={20}
                color={loginErrors.identifier ? COLORS.danger : COLORS.textSecondary}
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.textInput}
                placeholder="correo@ejemplo.com"
                placeholderTextColor={COLORS.textMuted}
                value={identifier}
                onChangeText={(val) => {
                  setIdentifier(val);
                  if (errorMessage) setErrorMessage(null);
                  if (loginErrors.identifier) {
                    setLoginErrors((p) => ({ ...p, identifier: undefined }));
                  }
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
              />
            </View>
            {loginErrors.identifier ? (
              <Text style={styles.regErrorTextHelper}>{loginErrors.identifier}</Text>
            ) : null}

            {/* Campo: Contraseña */}
            <Text style={styles.inputLabel}>Contraseña</Text>
            <View
              style={[
                styles.inputWrapper,
                loginErrors.password ? styles.inputWrapperError : undefined,
              ]}
            >
              <Ionicons
                name="lock-closed-outline"
                size={20}
                color={loginErrors.password ? COLORS.danger : COLORS.textSecondary}
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.textInput}
                placeholder="Tu contraseña"
                placeholderTextColor={COLORS.textMuted}
                value={password}
                onChangeText={(val) => {
                  setPassword(val);
                  if (errorMessage) setErrorMessage(null);
                  if (loginErrors.password) {
                    setLoginErrors((p) => ({ ...p, password: undefined }));
                  }
                }}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                returnKeyType="done"
                onSubmitEditing={handleLogin}
              />
              <TouchableOpacity
                style={styles.passwordToggleBtn}
                onPress={() => setShowPassword(!showPassword)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={COLORS.textSecondary}
                />
              </TouchableOpacity>
            </View>
            {loginErrors.password ? (
              <Text style={styles.regErrorTextHelper}>{loginErrors.password}</Text>
            ) : null}

            <TouchableOpacity
              style={{ alignSelf: 'flex-end', marginTop: 8 }}
              onPress={handleOpenResetModal}
              activeOpacity={0.7}
            >
              <Text style={styles.registerActionLink}>¿Olvidaste tu contraseña?</Text>
            </TouchableOpacity>

            {/* Botón Principal de Acceso */}
            <TouchableOpacity
              style={[styles.submitButton, isLoading && styles.submitButtonDisabled]}
              onPress={handleLogin}
              disabled={isLoading}
              activeOpacity={0.88}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Text style={styles.submitButtonText}>Ingresar</Text>
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                </>
              )}
            </TouchableOpacity>

            {/* Enlace Limpio para Nuevos Clientes */}
            <View style={styles.registerLinkRow}>
              <Text style={styles.registerPromptText}>¿Nuevo por aquí?</Text>
              <TouchableOpacity
                onPress={() => {
                  hapticImpact('light');
                  setIsRegisterModalVisible(true);
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.registerActionLink}>Crear cuenta</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Modal de Auto-Registro para Nuevos Clientes */}
      <Modal
        visible={isRegisterModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsRegisterModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.regModalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.regModalCard}>
            <View style={styles.regModalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="person-add" size={20} color={COLORS.primary} />
                <Text style={styles.regModalTitle}>Crear cuenta</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsRegisterModalVisible(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.regModalScroll}
              keyboardShouldPersistTaps="handled"
            >
              {/* Nombre Completo */}
              <CustomInput
                label="Nombre o negocio"
                placeholder="Ej. Juan Pérez"
                value={regName}
                onChangeText={(t) => {
                  setRegName(t);
                  if (regErrors.name) setRegErrors((p) => ({ ...p, name: '' }));
                }}
                maxLength={80}
                required
                icon="person-outline"
                error={regErrors.name}
                returnKeyType="next"
              />

              {/* Correo Electrónico */}
              <CustomInput
                label="Correo"
                placeholder="nombre@correo.com"
                value={regEmail}
                onChangeText={(t) => {
                  setRegEmail(t);
                  if (regErrors.email) setRegErrors((p) => ({ ...p, email: '' }));
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                maxLength={100}
                required
                icon="mail-outline"
                error={regErrors.email}
                returnKeyType="next"
              />

              {/* Teléfono / Celular */}
              <CustomInput
                label="Celular"
                placeholder="987654321"
                value={regPhone}
                onChangeText={(t) => {
                  setRegPhone(t);
                  if (regErrors.phone) setRegErrors((p) => ({ ...p, phone: '' }));
                }}
                keyboardType="phone-pad"
                maxLength={9}
                required
                icon="call-outline"
                error={regErrors.phone}
                returnKeyType="next"
              />

              {/* Distrito */}
              <Text style={styles.comboboxLabel}>
                Distrito <Text style={{ color: COLORS.danger }}>*</Text>
              </Text>
              <TouchableOpacity
                style={[styles.districtComboboxPill, regErrors.district ? styles.districtComboboxError : undefined]}
                onPress={() => {
                  hapticImpact('light');
                  setIsDistrictModalOpen(true);
                }}
                activeOpacity={0.8}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                  <Ionicons name="location" size={17} color={COLORS.primary} />
                  <Text style={styles.districtComboboxValue}>
                    {regDistrict || 'Elige tu distrito'}
                  </Text>
                </View>
                <Ionicons name="chevron-down" size={17} color="#64748B" />
              </TouchableOpacity>
              {regErrors.district ? (
                <Text style={styles.regErrorTextHelper}>{regErrors.district}</Text>
              ) : null}

              {/* Dirección de Entrega */}
              <CustomInput
                label="Dirección"
                placeholder="Av. Bolognesi 845"
                value={regAddress}
                onChangeText={(t) => {
                  setRegAddress(t);
                  if (regErrors.address) setRegErrors((p) => ({ ...p, address: '' }));
                }}
                maxLength={140}
                required
                icon="home-outline"
                error={regErrors.address}
                returnKeyType="next"
              />

              {/* Contraseña con indicador de fortaleza */}
              <CustomInput
                label="Contraseña"
                placeholder="Mínimo 8 caracteres (letras y números)"
                value={regPassword}
                onChangeText={(t) => {
                  setRegPassword(t);
                  if (regErrors.password) setRegErrors((p) => ({ ...p, password: '' }));
                }}
                maxLength={64}
                required
                secureTextEntry
                icon="lock-closed-outline"
                error={regErrors.password}
                returnKeyType="next"
                containerStyle={{ marginBottom: regPassword.length > 0 ? 6 : 16 }}
              />
              {regPassword.length > 0 ? (() => {
                const st = evaluatePasswordStrength(regPassword);
                return (
                  <View style={{ marginBottom: 14 }}>
                    <View style={{ flexDirection: 'row', gap: 6, marginBottom: 4 }}>
                      {[1, 2, 3].map((bar) => (
                        <View
                          key={bar}
                          style={{
                            flex: 1,
                            height: 4,
                            borderRadius: 2,
                            backgroundColor: st.score >= bar ? st.color : '#E2E8F0',
                          }}
                        />
                      ))}
                    </View>
                    <Text style={{ fontSize: 11.5, fontWeight: '600', color: st.color }}>
                      Seguridad: {st.label}{st.hint ? ` · ${st.hint}` : ''}
                    </Text>
                  </View>
                );
              })() : null}

              {/* Confirmación de Contraseña */}
              <CustomInput
                label="Confirmar contraseña"
                placeholder="Repite tu contraseña"
                value={regConfirmPassword}
                onChangeText={(t) => {
                  setRegConfirmPassword(t);
                  if (regErrors.confirmPassword) setRegErrors((p) => ({ ...p, confirmPassword: '' }));
                }}
                required
                secureTextEntry
                icon="shield-checkmark-outline"
                error={regErrors.confirmPassword}
                returnKeyType="done"
                onSubmitEditing={handleRegisterClient}
              />

              {/* Botón de Confirmación */}
              <TouchableOpacity
                style={[styles.confirmRegBtn, isRegSubmitting && styles.confirmRegBtnDisabled]}
                onPress={handleRegisterClient}
                disabled={isRegSubmitting}
                activeOpacity={0.88}
              >
                {isRegSubmitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
                    <Text style={styles.confirmRegBtnText}>Crear cuenta y entrar</Text>
                  </>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Desplegable de Selección de Distrito (Combobox) */}
      <Modal
        visible={isDistrictModalOpen}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsDistrictModalOpen(false)}
      >
        <View style={styles.districtModalBackdrop}>
          <TouchableOpacity
            style={{ flex: 1 }}
            activeOpacity={1}
            onPress={() => setIsDistrictModalOpen(false)}
          />
          <View style={styles.districtModalSheet}>
            <View style={styles.districtModalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="location" size={18} color={COLORS.primary} />
                <Text style={styles.districtModalTitle}>Distritos de Cobertura Tacna</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsDistrictModalOpen(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 320 }}>
              {availableDistricts.map((d) => {
                const isSelected = regDistrict === d;
                return (
                  <TouchableOpacity
                    key={d}
                    style={[
                      styles.districtOptionItem,
                      isSelected && styles.districtOptionItemActive,
                    ]}
                    onPress={() => {
                      hapticSelection();
                      setRegDistrict(d);
                      if (regErrors.district) setRegErrors((p) => ({ ...p, district: '' }));
                      setIsDistrictModalOpen(false);
                    }}
                    activeOpacity={0.7}
                  >
                    <Ionicons
                      name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color={isSelected ? COLORS.primary : '#94A3B8'}
                    />
                    <Text
                      style={[
                        styles.districtOptionText,
                        isSelected && styles.districtOptionTextActive,
                      ]}
                    >
                      {d}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal de Recuperación de Contraseña */}
      <Modal
        visible={isResetModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsResetModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.regModalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.regModalCard, { maxHeight: '55%' }]}>
            <View style={styles.regModalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="mail-open-outline" size={20} color={COLORS.primary} />
                <Text style={styles.regModalTitle}>Recuperar contraseña</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsResetModalVisible(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={{ padding: SPACING.md }}>
              <CustomInput
                label="Correo"
                placeholder="correo@ejemplo.com"
                value={resetEmail}
                onChangeText={(t) => {
                  setResetEmail(t);
                  if (resetError) setResetError(null);
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                icon="mail-outline"
                error={resetError || undefined}
                returnKeyType="done"
                onSubmitEditing={handleSendPasswordReset}
              />

              <TouchableOpacity
                style={[styles.confirmRegBtn, isResetSubmitting && styles.confirmRegBtnDisabled]}
                onPress={handleSendPasswordReset}
                disabled={isResetSubmitting}
                activeOpacity={0.88}
              >
                {isResetSubmitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="send" size={16} color="#FFFFFF" />
                    <Text style={styles.confirmRegBtnText}>Enviar enlace</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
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
  scrollContent: {
    padding: SPACING.lg,
    paddingBottom: 40,
  },
  brandHero: {
    alignItems: 'center',
    paddingVertical: SPACING.lg,
  },
  logoCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    marginBottom: 10,
  },
  appName: {
    fontSize: 24,
    fontWeight: '900',
    color: COLORS.secondary,
    letterSpacing: -0.5,
  },
  appTagline: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: 20,
    lineHeight: 18,
  },
  authProviderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  authProviderPillCloud: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  authProviderPillLocal: {
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
  },
  authProviderPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  inputWrapperError: {
    borderColor: COLORS.danger,
    backgroundColor: '#FEF2F2',
  },
  loginCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
  },
  cardHeaderTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.secondary,
  },
  cardHeaderSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 3,
    marginBottom: SPACING.md,
    lineHeight: 16,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: RADIUS.md,
    padding: 10,
    gap: 8,
    marginBottom: 14,
  },
  errorBannerText: {
    fontSize: 12,
    color: COLORS.danger,
    fontWeight: '600',
    flex: 1,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 6,
    marginTop: 6,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    height: TOUCH_TARGET.buttonHeight,
    marginBottom: 10,
  },
  inputIcon: {
    marginRight: 8,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textPrimary,
    height: '100%',
  },
  passwordToggleBtn: {
    padding: 6,
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    height: TOUCH_TARGET.buttonHeight,
    gap: 8,
    elevation: 2,
  },
  submitButtonDisabled: {
    opacity: 0.7,
  },
  submitButtonText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  registerLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 18,
    paddingVertical: 4,
  },
  registerPromptText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  registerActionLink: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primary,
  },
  /* Modal de Registro de Cliente */
  regModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  regModalCard: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '90%',
    paddingBottom: 24,
  },
  regModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  regModalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.secondary,
  },
  regModalScroll: {
    padding: 18,
  },
  comboboxLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 6,
    marginTop: 6,
  },
  districtComboboxPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    height: TOUCH_TARGET.buttonHeight,
    marginBottom: 10,
  },
  districtComboboxError: {
    borderColor: COLORS.danger,
    backgroundColor: '#FEF2F2',
  },
  districtComboboxValue: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  regErrorTextHelper: {
    fontSize: 11,
    color: COLORS.danger,
    marginTop: -4,
    marginBottom: 8,
    fontWeight: '600',
  },
  districtModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  districtModalSheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: Platform.OS === 'ios' ? 32 : 18,
  },
  districtModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    marginBottom: 8,
  },
  districtModalTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.secondary,
  },
  districtOptionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: RADIUS.sm,
  },
  districtOptionItemActive: {
    backgroundColor: '#EFF6FF',
  },
  districtOptionText: {
    fontSize: 13.5,
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  districtOptionTextActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
  confirmRegBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    gap: 8,
    elevation: 2,
    marginTop: 6,
  },
  confirmRegBtnDisabled: {
    opacity: 0.6,
  },
  confirmRegBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
