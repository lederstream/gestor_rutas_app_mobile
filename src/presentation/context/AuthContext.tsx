import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { AppState, AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { User, UserRole, UserAccount, REGISTERED_ACCOUNTS } from '../../domain/models/User';
import {
  FirebaseAuthService,
  FirebaseRegisterInput,
  mapFirebaseAuthError,
} from '../../infrastructure/services/firebaseAuthService';
import { sqliteOrderRepository } from '../../infrastructure/repositories/SQLiteOrderRepository';
import { FirestoreCatalogService } from '../../infrastructure/services/firestoreCatalogService';
import { evaluatePasswordStrength } from '../../utils/security';
import { hapticImpact, hapticNotification } from '../../utils/haptics';

const AUTH_STORAGE_KEY = '@gestor_rutas_auth_user_v5';
const FLEET_STORAGE_KEY = '@gestor_rutas_fleet_directory_v5';
const CUSTOMERS_CACHE_KEY = '@gestor_rutas_customers_v3_tacna';

const sanitizeAccountForStorage = (acc: UserAccount): UserAccount => {
  const { password: _removed, ...safeAccount } = acc;
  return safeAccount;
};

export interface AuthContextType {
  user: User | null;
  role: UserRole | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isFirebaseEnabled: boolean;
  emailVerified: boolean;
  authMode: 'FIREBASE' | 'UNCONFIGURED';
  accounts: UserAccount[];
  login: (identifier: string, password: string) => Promise<{ success: boolean; error?: string }>;
  registerWithEmail: (
    input: FirebaseRegisterInput
  ) => Promise<{ success: boolean; user?: User; error?: string }>;
  logout: () => Promise<void>;
  registerUser: (newAccount: UserAccount) => Promise<boolean>;
  updateAccount: (updatedAccount: UserAccount) => Promise<boolean>;
  deleteAccount: (id: string) => Promise<boolean>;
  updateProfile: (updatedData: Partial<User>) => Promise<{ success: boolean; error?: string }>;
  updatePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ success: boolean; error?: string }>;
  resetPassword: (email: string) => Promise<{ success: boolean; error?: string }>;
  resendVerificationEmail: () => Promise<{ success: boolean; error?: string }>;
  refreshEmailVerification: () => Promise<boolean>;
  resetToInitialProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const isFirebaseEnabled = FirebaseAuthService.isEnabled();
  const [user, setUser] = useState<User | null>(null);
  const [accounts, setAccounts] = useState<UserAccount[]>(REGISTERED_ACCOUNTS);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    let unsubscribeFirebase: (() => void) | null = null;

    const initialize = async () => {
      try {
        // 1. Cargar directorio de flota local (sin contraseñas almacenadas)
        const storedFleet = await AsyncStorage.getItem(FLEET_STORAGE_KEY);
        let currentFleet: UserAccount[] = [...REGISTERED_ACCOUNTS];
        if (storedFleet) {
          try {
            const parsed: UserAccount[] = JSON.parse(storedFleet);
            if (Array.isArray(parsed) && parsed.length > 0) {
              currentFleet = parsed.map(sanitizeAccountForStorage);
            }
          } catch {
            currentFleet = [...REGISTERED_ACCOUNTS];
          }
        }

        if (isMounted) {
          setAccounts(currentFleet);
        }
        await AsyncStorage.setItem(FLEET_STORAGE_KEY, JSON.stringify(currentFleet));

        // 2. Suscribir sesión real a Firebase Authentication
        if (isFirebaseEnabled) {
          unsubscribeFirebase = FirebaseAuthService.subscribeAuthState(async (fbUser) => {
            if (!isMounted) return;

            if (fbUser) {
              const cachedRaw = await AsyncStorage.getItem(AUTH_STORAGE_KEY);
              let cachedUser: User | null = null;
              if (cachedRaw) {
                try {
                  const parsed = JSON.parse(cachedRaw) as User;
                  if (parsed.id === fbUser.uid) {
                    cachedUser = parsed;
                  }
                } catch {
                  cachedUser = null;
                }
              }

              const cloudProfile = await FirebaseAuthService.getUserProfile(
                fbUser.uid,
                fbUser.email
              );

              const resolvedUser: User = {
                ...(cloudProfile ||
                  cachedUser || {
                    id: fbUser.uid,
                    username: fbUser.email || fbUser.uid,
                    name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Usuario',
                    phone: '',
                    email: fbUser.email || undefined,
                    role: 'CLIENT' as UserRole,
                    district: 'Tacna (Cercado)',
                  }),
                emailVerified: fbUser.emailVerified,
              };

              if (isMounted) {
                setUser(resolvedUser);
                setIsLoading(false);
              }
              await AsyncStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(resolvedUser));
            } else {
              if (isMounted) {
                setUser(null);
                setIsLoading(false);
              }
              await AsyncStorage.removeItem(AUTH_STORAGE_KEY);
            }
          });
        } else {
          if (isMounted) {
            setUser(null);
            setIsLoading(false);
          }
        }
      } catch (err) {
        console.warn('Error inicializando autenticación:', err);
        if (isMounted) {
          setUser(null);
          setIsLoading(false);
        }
      }
    };

    initialize();

    return () => {
      isMounted = false;
      if (unsubscribeFirebase) {
        unsubscribeFirebase();
      }
    };
  }, [isFirebaseEnabled]);

  // Suscripción en tiempo real a la flota de conductores en Firestore
  useEffect(() => {
    if (!user || !FirestoreCatalogService.isEnabled()) return;

    const unsubscribeDrivers = FirestoreCatalogService.subscribeDrivers(
      (cloudDrivers) => {
        const sanitized = cloudDrivers.map(sanitizeAccountForStorage);
        setAccounts(sanitized);
        AsyncStorage.setItem(FLEET_STORAGE_KEY, JSON.stringify(sanitized)).catch(() => {});
      },
      () => {
        if (user.role === 'ADMIN') {
          FirestoreCatalogService.seedDriversIfEmpty(REGISTERED_ACCOUNTS).catch(() => {});
        }
      }
    );

    return () => {
      unsubscribeDrivers();
    };
  }, [user?.id, user?.role]);

  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  // Verificación automática del correo al volver a la app desde el cliente de email
  useEffect(() => {
    if (!user || !isFirebaseEnabled || user.emailVerified) return;

    const subscription = AppState.addEventListener('change', async (nextState) => {
      const wasBackground =
        appStateRef.current === 'background' || appStateRef.current === 'inactive';
      appStateRef.current = nextState;

      if (wasBackground && nextState === 'active') {
        try {
          const verified = await FirebaseAuthService.reloadEmailVerificationStatus();
          if (verified) {
            setUser((prev) => {
              if (!prev) return prev;
              const updated = { ...prev, emailVerified: true };
              AsyncStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updated)).catch(() => {});
              return updated;
            });
            hapticNotification('success');
          }
        } catch {
          // Ignorar fallos silenciosos si vuelve sin conexión
        }
      }
    });

    return () => {
      subscription.remove();
    };
  }, [user?.id, user?.emailVerified, isFirebaseEnabled]);

  const login = useCallback(
    async (
      identifier: string,
      password: string
    ): Promise<{ success: boolean; error?: string }> => {
      const cleanEmail = identifier.trim().toLowerCase();
      const cleanPass = password.trim();

      if (!cleanEmail || !cleanPass) {
        hapticNotification('error');
        return {
          success: false,
          error: 'Ingresa tu correo electrónico y contraseña.',
        };
      }

      if (!isFirebaseEnabled) {
        hapticNotification('error');
        return {
          success: false,
          error: 'Configura las variables EXPO_PUBLIC_FIREBASE_* en .env para iniciar sesión.',
        };
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        hapticNotification('error');
        return {
          success: false,
          error: 'Ingresa un correo electrónico válido.',
        };
      }

      try {
        const authenticatedUser = await FirebaseAuthService.signIn(cleanEmail, cleanPass);
        setUser(authenticatedUser);
        await AsyncStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(authenticatedUser));
        hapticNotification('success');
        return { success: true };
      } catch (err: any) {
        hapticNotification('error');
        return {
          success: false,
          error: mapFirebaseAuthError(err),
        };
      }
    },
    [isFirebaseEnabled]
  );

  const registerWithEmail = useCallback(
    async (
      input: FirebaseRegisterInput
    ): Promise<{ success: boolean; user?: User; error?: string }> => {
      const cleanEmail = input.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        hapticNotification('error');
        return { success: false, error: 'Ingresa un correo electrónico válido.' };
      }

      if (!input.password || input.password.trim().length < 6) {
        hapticNotification('error');
        return {
          success: false,
          error: 'La contraseña debe tener al menos 6 caracteres.',
        };
      }

      if (!isFirebaseEnabled) {
        hapticNotification('error');
        return {
          success: false,
          error: 'Configura las variables EXPO_PUBLIC_FIREBASE_* en .env para registrar cuentas.',
        };
      }

      try {
        const createdUser = await FirebaseAuthService.register({
          ...input,
          email: cleanEmail,
          password: input.password.trim(),
        });
        setUser(createdUser);
        await AsyncStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(createdUser));
        hapticNotification('success');
        return { success: true, user: createdUser };
      } catch (err: any) {
        hapticNotification('error');
        return {
          success: false,
          error: mapFirebaseAuthError(err),
        };
      }
    },
    [isFirebaseEnabled]
  );

  const logout = useCallback(async () => {
    hapticImpact('medium');
    try {
      if (isFirebaseEnabled) {
        await FirebaseAuthService.signOut();
      }
      await AsyncStorage.removeItem(AUTH_STORAGE_KEY);
      // Purga de datos sensibles en equipos compartidos (cartera cacheada + pedidos ya respaldados)
      await AsyncStorage.removeItem(CUSTOMERS_CACHE_KEY);
      await sqliteOrderRepository.clearSyncedOrders();
    } catch (err) {
      console.warn('Error al cerrar sesión:', err);
    } finally {
      setUser(null);
    }
  }, [isFirebaseEnabled]);

  const registerUser = useCallback(
    async (newAccount: UserAccount): Promise<boolean> => {
      if (user?.role !== 'ADMIN') {
        hapticNotification('error');
        return false;
      }
      try {
        const sanitized = sanitizeAccountForStorage(newAccount);
        const updatedAccounts = [...accounts, sanitized];
        setAccounts(updatedAccounts);
        await AsyncStorage.setItem(FLEET_STORAGE_KEY, JSON.stringify(updatedAccounts));
        FirestoreCatalogService.upsertDriver(sanitized).catch(() => {});
        hapticNotification('success');
        return true;
      } catch (err) {
        console.warn('Error al registrar unidad de flota:', err);
        hapticNotification('error');
        return false;
      }
    },
    [accounts, user?.role]
  );

  const updateAccount = useCallback(
    async (updatedAccount: UserAccount): Promise<boolean> => {
      if (user?.role !== 'ADMIN') {
        hapticNotification('error');
        return false;
      }
      try {
        const sanitized = sanitizeAccountForStorage(updatedAccount);
        const updatedAccounts = accounts.map((acc) =>
          acc.id === sanitized.id ? sanitized : acc
        );
        setAccounts(updatedAccounts);
        await AsyncStorage.setItem(FLEET_STORAGE_KEY, JSON.stringify(updatedAccounts));
        FirestoreCatalogService.upsertDriver(sanitized).catch(() => {});
        hapticNotification('success');
        return true;
      } catch (err) {
        console.warn('Error al actualizar unidad de flota:', err);
        hapticNotification('error');
        return false;
      }
    },
    [accounts, user?.role]
  );

  const deleteAccount = useCallback(
    async (id: string): Promise<boolean> => {
      if (user?.role !== 'ADMIN') {
        hapticNotification('error');
        return false;
      }
      try {
        const updatedAccounts = accounts.filter((acc) => acc.id !== id);
        setAccounts(updatedAccounts);
        await AsyncStorage.setItem(FLEET_STORAGE_KEY, JSON.stringify(updatedAccounts));
        FirestoreCatalogService.deleteDriver(id).catch(() => {});
        hapticNotification('success');
        return true;
      } catch (err) {
        console.warn('Error al eliminar unidad de flota:', err);
        hapticNotification('error');
        return false;
      }
    },
    [accounts, user?.role]
  );

  const updateProfile = useCallback(
    async (updatedData: Partial<User>): Promise<{ success: boolean; error?: string }> => {
      if (!user) {
        return { success: false, error: 'No hay una sesión activa.' };
      }

      if (updatedData.name !== undefined && !updatedData.name.trim()) {
        hapticNotification('error');
        return { success: false, error: 'El nombre completo no puede quedar vacío.' };
      }

      if (updatedData.phone !== undefined && !updatedData.phone.trim()) {
        hapticNotification('error');
        return {
          success: false,
          error: 'El número de teléfono es obligatorio.',
        };
      }

      try {
        // Bloquear modificación de id y role desde actualizaciones de perfil del usuario
        const { id: _ignoredId, role: _ignoredRole, ...safeChanges } = updatedData;

        const newProfile: User = {
          ...user,
          ...safeChanges,
          id: user.id,
          role: user.role,
          name: safeChanges.name !== undefined ? safeChanges.name.trim() : user.name,
          phone: safeChanges.phone !== undefined ? safeChanges.phone.trim() : user.phone,
          email: safeChanges.email !== undefined ? safeChanges.email.trim() : user.email,
          vehicleInfo:
            safeChanges.vehicleInfo !== undefined
              ? safeChanges.vehicleInfo.trim()
              : user.vehicleInfo,
          driverCode:
            safeChanges.driverCode !== undefined
              ? safeChanges.driverCode.trim()
              : user.driverCode,
        };

        setUser(newProfile);
        await AsyncStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(newProfile));

        if (isFirebaseEnabled) {
          await FirebaseAuthService.updateEditableProfile(user.id, safeChanges);
        }

        hapticNotification('success');
        return { success: true };
      } catch (err) {
        console.warn('Error al actualizar perfil:', err);
        hapticNotification('error');
        return { success: false, error: 'No se pudieron guardar los cambios del perfil.' };
      }
    },
    [user, isFirebaseEnabled]
  );

  const updatePassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string
    ): Promise<{ success: boolean; error?: string }> => {
      if (!user) {
        return { success: false, error: 'No hay una sesión activa.' };
      }

      const cleanCurrent = currentPassword.trim();
      const cleanNew = newPassword.trim();

      if (!cleanCurrent || !cleanNew) {
        hapticNotification('error');
        return { success: false, error: 'Ingresa la contraseña actual y la nueva contraseña.' };
      }

      const strength = evaluatePasswordStrength(cleanNew);
      if (!strength.isValid) {
        hapticNotification('error');
        return {
          success: false,
          error:
            strength.hint ||
            'La nueva contraseña debe tener al menos 8 caracteres con letras y números.',
        };
      }

      if (!isFirebaseEnabled) {
        hapticNotification('error');
        return {
          success: false,
          error: 'Firebase Authentication no está configurado.',
        };
      }

      try {
        await FirebaseAuthService.updatePassword(cleanCurrent, cleanNew);
        hapticNotification('success');
        return { success: true };
      } catch (err: any) {
        hapticNotification('error');
        return { success: false, error: mapFirebaseAuthError(err) };
      }
    },
    [user, isFirebaseEnabled]
  );

  const resetPassword = useCallback(
    async (email: string): Promise<{ success: boolean; error?: string }> => {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return { success: false, error: 'Ingresa un correo electrónico válido.' };
      }
      if (!isFirebaseEnabled) {
        return { success: false, error: 'Recuperación no disponible en este momento.' };
      }
      try {
        await FirebaseAuthService.sendPasswordReset(cleanEmail);
        hapticNotification('success');
        return { success: true };
      } catch (err: any) {
        // Anti-enumeración: no revelar si un correo existe o no en el sistema
        if (err?.code === 'auth/user-not-found') {
          hapticNotification('success');
          return { success: true };
        }
        hapticNotification('error');
        return { success: false, error: mapFirebaseAuthError(err) };
      }
    },
    [isFirebaseEnabled]
  );

  const resendVerificationEmail = useCallback(async (): Promise<{
    success: boolean;
    error?: string;
  }> => {
    if (!isFirebaseEnabled) {
      return { success: false, error: 'Verificación no disponible en modo local.' };
    }
    try {
      await FirebaseAuthService.resendEmailVerification();
      hapticNotification('success');
      return { success: true };
    } catch (err: any) {
      hapticNotification('error');
      return { success: false, error: mapFirebaseAuthError(err) };
    }
  }, [isFirebaseEnabled]);

  const refreshEmailVerification = useCallback(async (): Promise<boolean> => {
    if (!isFirebaseEnabled) return true;
    try {
      const verified = await FirebaseAuthService.reloadEmailVerificationStatus();
      setUser((prev) => (prev ? { ...prev, emailVerified: verified } : prev));
      return verified;
    } catch {
      return false;
    }
  }, [isFirebaseEnabled]);

  const resetToInitialProfile = useCallback(async () => {
    if (!user || !isFirebaseEnabled) return;
    const cloudProfile = await FirebaseAuthService.getUserProfile(user.id, user.email);
    if (cloudProfile) {
      setUser(cloudProfile);
      await AsyncStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(cloudProfile));
      hapticNotification('success');
    }
  }, [user, isFirebaseEnabled]);

  const value = useMemo(
    () => ({
      user,
      role: user?.role || null,
      isAuthenticated: Boolean(user),
      isLoading,
      isFirebaseEnabled,
      emailVerified: Boolean(user?.emailVerified ?? !isFirebaseEnabled),
      authMode: (isFirebaseEnabled ? 'FIREBASE' : 'UNCONFIGURED') as
        | 'FIREBASE'
        | 'UNCONFIGURED',
      accounts,
      login,
      registerWithEmail,
      logout,
      registerUser,
      updateAccount,
      deleteAccount,
      updateProfile,
      updatePassword,
      resetPassword,
      resendVerificationEmail,
      refreshEmailVerification,
      resetToInitialProfile,
    }),
    [
      user,
      isLoading,
      isFirebaseEnabled,
      accounts,
      login,
      registerWithEmail,
      logout,
      registerUser,
      updateAccount,
      deleteAccount,
      updateProfile,
      updatePassword,
      resetPassword,
      resendVerificationEmail,
      refreshEmailVerification,
      resetToInitialProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe utilizarse dentro de un AuthProvider');
  }
  return context;
};
