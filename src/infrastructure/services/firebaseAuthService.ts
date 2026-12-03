import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
  onAuthStateChanged,
  updateProfile as updateFirebaseProfile,
  updatePassword as updateFirebasePassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  firebaseAuth,
  firestoreDb,
  isFirebaseConfigured,
} from '../firebase/firebaseConfig';
import { User, UserRole } from '../../domain/models/User';

export interface FirebaseRegisterInput {
  email: string;
  password: string;
  name: string;
  phone: string;
  district?: string;
  deliveryAddress?: string;
  addressReference?: string;
  customerId?: string;
  latitude?: number;
  longitude?: number;
  hasConfirmedPin?: boolean;
}

const stripUndefined = <T extends Record<string, any>>(obj: T): Record<string, any> => {
  const clean: Record<string, any> = {};
  Object.keys(obj).forEach((key) => {
    if (obj[key] !== undefined) {
      clean[key] = obj[key];
    }
  });
  return clean;
};

export const mapFirebaseAuthError = (error: any): string => {
  const code = error?.code || '';
  switch (code) {
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return 'El formato del correo electrónico no es válido.';
    case 'auth/invalid-action-code':
    case 'auth/expired-action-code':
      return 'El enlace ha expirado o ya fue utilizado. Solicita uno nuevo.';
    case 'auth/user-disabled':
      return 'Esta cuenta ha sido deshabilitada por el administrador.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Correo o contraseña incorrectos. Verifica tus credenciales.';
    case 'auth/email-already-in-use':
      return 'Este correo electrónico ya está registrado.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/network-request-failed':
      return 'No hay conexión a internet para validar tus credenciales.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.';
    case 'auth/requires-recent-login':
      return 'Por seguridad, vuelve a iniciar sesión antes de cambiar tu contraseña.';
    default:
      return error?.message || 'Error de autenticación.';
  }
};

export class FirebaseAuthService {
  static isEnabled(): boolean {
    return Boolean(isFirebaseConfigured && firebaseAuth);
  }

  static subscribeAuthState(
    callback: (firebaseUser: FirebaseUser | null) => void
  ): () => void {
    if (!firebaseAuth) {
      callback(null);
      return () => {};
    }
    return onAuthStateChanged(firebaseAuth, callback);
  }

  static async getUserProfile(uid: string, fallbackEmail?: string | null): Promise<User | null> {
    if (!firestoreDb) return null;

    try {
      const ref = doc(firestoreDb, 'users', uid);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data() as Partial<User>;
        return {
          id: uid,
          username: data.username || fallbackEmail || uid,
          name: data.name || fallbackEmail?.split('@')[0] || 'Usuario',
          phone: data.phone || '',
          email: data.email || fallbackEmail || undefined,
          role: (data.role as UserRole) || 'CLIENT',
          avatar: data.avatar,
          vehicleInfo: data.vehicleInfo,
          driverCode: data.driverCode,
          specialtyCategory: data.specialtyCategory,
          specialtyLabel: data.specialtyLabel,
          customerId: data.customerId,
          deliveryAddress: data.deliveryAddress,
          district: data.district,
          addressReference: data.addressReference,
          latitude: data.latitude,
          longitude: data.longitude,
          hasConfirmedPin: data.hasConfirmedPin,
        };
      }
      return null;
    } catch (error) {
      console.warn('No se pudo leer el perfil en Firestore:', error);
      return null;
    }
  }

  /**
   * Crea el documento inicial en Firestore estrictamente con rol CLIENT (principio de mínimo privilegio).
   */
  static async createInitialClientProfile(user: User): Promise<void> {
    if (!firestoreDb) return;
    try {
      const ref = doc(firestoreDb, 'users', user.id);
      await setDoc(
        ref,
        stripUndefined({
          ...user,
          role: 'CLIENT',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }),
        { merge: true }
      );
    } catch (error) {
      console.warn('No se pudo crear el perfil inicial en Firestore:', error);
    }
  }

  /**
   * Actualiza datos editables del perfil omitiendo `role` e `id` para prevenir escalación de privilegios.
   */
  static async updateEditableProfile(uid: string, data: Partial<User>): Promise<void> {
    if (!firestoreDb) return;
    try {
      const { role: _ignoredRole, id: _ignoredId, ...safeFields } = data;
      const ref = doc(firestoreDb, 'users', uid);
      await setDoc(
        ref,
        stripUndefined({
          ...safeFields,
          updatedAt: new Date().toISOString(),
        }),
        { merge: true }
      );
    } catch (error) {
      console.warn('No se pudo actualizar el perfil en Firestore:', error);
    }
  }

  static async signIn(email: string, password: string): Promise<User> {
    if (!firebaseAuth) {
      throw new Error('Firebase Authentication no está configurado en el entorno.');
    }

    const credential = await signInWithEmailAndPassword(
      firebaseAuth,
      email.trim().toLowerCase(),
      password
    );
    const fbUser = credential.user;

    const existingProfile = await this.getUserProfile(fbUser.uid, fbUser.email);
    if (existingProfile) {
      return {
        ...existingProfile,
        emailVerified: fbUser.emailVerified,
      };
    }

    // Principio de mínimo privilegio: toda cuenta nueva sin documento inicia como CLIENT.
    // Los roles ADMIN o DISTRIBUTOR se asignan exclusivamente desde Firebase Console o por un ADMIN.
    const defaultClientProfile: User = {
      id: fbUser.uid,
      username: fbUser.email || fbUser.uid,
      name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Usuario',
      phone: '',
      email: fbUser.email || email.trim().toLowerCase(),
      role: 'CLIENT',
      district: 'Tacna (Cercado)',
      hasConfirmedPin: false,
      emailVerified: fbUser.emailVerified,
    };

    await this.createInitialClientProfile(defaultClientProfile);
    return defaultClientProfile;
  }

  /**
   * Registro público restringido exclusivamente al rol CLIENT.
   */
  static async register(input: FirebaseRegisterInput): Promise<User> {
    if (!firebaseAuth) {
      throw new Error('Firebase Authentication no está configurado en el entorno.');
    }

    const cleanEmail = input.email.trim().toLowerCase();
    const credential = await createUserWithEmailAndPassword(
      firebaseAuth,
      cleanEmail,
      input.password
    );
    const fbUser = credential.user;

    try {
      await updateFirebaseProfile(fbUser, { displayName: input.name.trim() });
    } catch {
      // Continuar si el ajuste de displayName presenta latencia
    }

    // Enviar correo de verificación de forma no bloqueante
    sendEmailVerification(fbUser).catch(() => {});

    const profile: User = {
      id: fbUser.uid,
      username: input.phone.trim() || cleanEmail,
      name: input.name.trim(),
      phone: input.phone.trim(),
      email: cleanEmail,
      role: 'CLIENT',
      customerId: input.customerId,
      deliveryAddress: input.deliveryAddress?.trim(),
      district: input.district?.trim() || 'Tacna (Cercado)',
      addressReference: input.addressReference?.trim(),
      latitude: input.latitude,
      longitude: input.longitude,
      hasConfirmedPin: input.hasConfirmedPin ?? false,
      emailVerified: fbUser.emailVerified,
    };

    await this.createInitialClientProfile(profile);
    return profile;
  }

  static async resendEmailVerification(): Promise<void> {
    if (!firebaseAuth?.currentUser) {
      throw new Error('No hay sesión activa.');
    }
    await sendEmailVerification(firebaseAuth.currentUser);
  }

  static async reloadEmailVerificationStatus(): Promise<boolean> {
    if (!firebaseAuth?.currentUser) return false;
    await firebaseAuth.currentUser.reload();
    return Boolean(firebaseAuth.currentUser.emailVerified);
  }

  static async updatePassword(currentPassword: string, newPassword: string): Promise<void> {
    if (!firebaseAuth || !firebaseAuth.currentUser || !firebaseAuth.currentUser.email) {
      throw new Error('No existe una sesión activa en Firebase Authentication.');
    }
    const credential = EmailAuthProvider.credential(
      firebaseAuth.currentUser.email,
      currentPassword
    );
    await reauthenticateWithCredential(firebaseAuth.currentUser, credential);
    await updateFirebasePassword(firebaseAuth.currentUser, newPassword);
  }

  static async sendPasswordReset(email: string): Promise<void> {
    if (!firebaseAuth) {
      throw new Error('El servicio de autenticación no está disponible.');
    }
    await sendPasswordResetEmail(firebaseAuth, email.trim().toLowerCase());
  }

  static async signOut(): Promise<void> {
    if (!firebaseAuth) return;
    await signOut(firebaseAuth);
  }
}
