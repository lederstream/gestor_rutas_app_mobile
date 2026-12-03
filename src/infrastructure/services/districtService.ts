import AsyncStorage from '@react-native-async-storage/async-storage';
import { AVAILABLE_DISTRICTS } from '../../utils/constants';
import { FirestoreCatalogService } from './firestoreCatalogService';

const DISTRICTS_STORAGE_KEY = '@gestor_rutas_districts_v2';
const DISTRICTS_PENDING_KEY = '@gestor_rutas_districts_dirty_v1';

export const syncPendingDistricts = async (): Promise<void> => {
  if (!FirestoreCatalogService.isEnabled()) return;
  try {
    const isDirty = await AsyncStorage.getItem(DISTRICTS_PENDING_KEY);
    if (isDirty !== '1') return;
    const raw = await AsyncStorage.getItem(DISTRICTS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      await FirestoreCatalogService.saveDistricts(parsed);
      await AsyncStorage.removeItem(DISTRICTS_PENDING_KEY);
    }
  } catch {
    // Reintentar en la próxima oportunidad con red
  }
};

export const getSavedDistricts = async (): Promise<string[]> => {
  const isDirty = await AsyncStorage.getItem(DISTRICTS_PENDING_KEY).catch(() => null);

  if (FirestoreCatalogService.isEnabled() && isDirty !== '1') {
    const cloudDistricts = await FirestoreCatalogService.fetchDistricts();
    if (cloudDistricts && cloudDistricts.length > 0) {
      AsyncStorage.setItem(DISTRICTS_STORAGE_KEY, JSON.stringify(cloudDistricts)).catch(
        () => {}
      );
      return cloudDistricts;
    }
  }

  try {
    const raw = await AsyncStorage.getItem(DISTRICTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Error reading districts from storage', e);
  }
  return [...AVAILABLE_DISTRICTS];
};

export const subscribeSavedDistricts = (
  onChange: (districts: string[]) => void
): (() => void) => {
  getSavedDistricts().then(onChange).catch(() => {});

  if (!FirestoreCatalogService.isEnabled()) {
    return () => {};
  }

  syncPendingDistricts().catch(() => {});

  return FirestoreCatalogService.subscribeDistricts(async (cloudDistricts) => {
    const isDirty = await AsyncStorage.getItem(DISTRICTS_PENDING_KEY).catch(() => null);
    if (isDirty === '1') return;
    AsyncStorage.setItem(DISTRICTS_STORAGE_KEY, JSON.stringify(cloudDistricts)).catch(
      () => {}
    );
    onChange(cloudDistricts);
  });
};

export const saveDistricts = async (districts: string[]): Promise<boolean> => {
  try {
    await AsyncStorage.setItem(DISTRICTS_STORAGE_KEY, JSON.stringify(districts));
    if (FirestoreCatalogService.isEnabled()) {
      try {
        await FirestoreCatalogService.saveDistricts(districts);
        await AsyncStorage.removeItem(DISTRICTS_PENDING_KEY);
      } catch {
        await AsyncStorage.setItem(DISTRICTS_PENDING_KEY, '1');
      }
    }
    return true;
  } catch (e) {
    console.warn('Error saving districts to storage', e);
    return false;
  }
};

export const resetDefaultDistricts = async (): Promise<string[]> => {
  await saveDistricts([...AVAILABLE_DISTRICTS]);
  return [...AVAILABLE_DISTRICTS];
};

export const addDistrict = async (
  name: string
): Promise<{ success: boolean; error?: string; districts: string[] }> => {
  const trimmed = name.trim();
  if (!trimmed) {
    return {
      success: false,
      error: 'Ingresa el nombre del distrito.',
      districts: await getSavedDistricts(),
    };
  }
  const current = await getSavedDistricts();
  if (current.some((d) => d.toLowerCase() === trimmed.toLowerCase())) {
    return {
      success: false,
      error: 'Este distrito ya existe en la lista de cobertura.',
      districts: current,
    };
  }
  const updated = [...current, trimmed];
  await saveDistricts(updated);
  return { success: true, districts: updated };
};

export const updateDistrict = async (
  oldName: string,
  newName: string
): Promise<{ success: boolean; error?: string; districts: string[] }> => {
  const trimmed = newName.trim();
  if (!trimmed) {
    return {
      success: false,
      error: 'El nombre del distrito no puede quedar vacío.',
      districts: await getSavedDistricts(),
    };
  }
  const current = await getSavedDistricts();
  const duplicate = current.some(
    (d) =>
      d.toLowerCase() === trimmed.toLowerCase() &&
      d.toLowerCase() !== oldName.toLowerCase()
  );
  if (duplicate) {
    return {
      success: false,
      error: 'Ya existe otro distrito con ese nombre.',
      districts: current,
    };
  }
  const updated = current.map((d) => (d === oldName ? trimmed : d));
  await saveDistricts(updated);
  return { success: true, districts: updated };
};

export const deleteDistrict = async (
  name: string
): Promise<{ success: boolean; error?: string; districts: string[] }> => {
  const current = await getSavedDistricts();
  if (current.length <= 1) {
    return {
      success: false,
      error: 'Debe mantenerse al menos un distrito activo.',
      districts: current,
    };
  }
  const updated = current.filter((d) => d !== name);
  await saveDistricts(updated);
  return { success: true, districts: updated };
};
