import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth, initializeAuth, Auth, Persistence } from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import { getStorage, FirebaseStorage } from 'firebase/storage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

export const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || '',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '',
};

const isPlaceholder = (value: string): boolean => {
  const trimmed = value.trim();
  return !trimmed || trimmed.startsWith('your_') || trimmed.includes('YOUR_');
};

export const isFirebaseConfigured: boolean =
  !isPlaceholder(firebaseConfig.apiKey) &&
  !isPlaceholder(firebaseConfig.projectId) &&
  !isPlaceholder(firebaseConfig.appId);

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;

if (isFirebaseConfigured) {
  appInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

  if (Platform.OS === 'web') {
    authInstance = getAuth(appInstance);
  } else {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const firebaseAuthModule = require('firebase/auth') as {
        getReactNativePersistence?: (storage: typeof AsyncStorage) => Persistence;
      };
      if (typeof firebaseAuthModule.getReactNativePersistence === 'function') {
        authInstance = initializeAuth(appInstance, {
          persistence: firebaseAuthModule.getReactNativePersistence(AsyncStorage),
        });
      } else {
        authInstance = getAuth(appInstance);
      }
    } catch {
      authInstance = getAuth(appInstance);
    }
  }

  dbInstance = getFirestore(appInstance);
  storageInstance = getStorage(appInstance);
}

export const firebaseApp = appInstance;
export const firebaseAuth = authInstance;
export const firestoreDb = dbInstance;
export const firebaseStorage = storageInstance;
