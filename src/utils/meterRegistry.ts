import {
  MeterCategory,
  MeterDefinition,
  MeterRegistryDoc,
} from '../types';
import { METERS_CATALOG } from '../data/meterCatalog';
import {
  deleteCustomMeterDocFromCloud,
  isCurrentAuthOwner,
  upsertMeterRegistryDocToCloud,
} from './firebaseDb';

const LOCAL_REGISTRY_DOCS_KEY = 'gpf_dynamic_meter_registry_v1';

const BUILT_IN_ID_SET = new Set(METERS_CATALOG.map((m) => m.id));

let cachedRegistryDocs: MeterRegistryDoc[] = loadLocalRegistryDocs();
let registryListeners: Array<(meters: MeterDefinition[]) => void> = [];

function loadLocalRegistryDocs(): MeterRegistryDoc[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_REGISTRY_DOCS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistLocalRegistryDocs(docs: MeterRegistryDoc[]): void {
  cachedRegistryDocs = docs;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_REGISTRY_DOCS_KEY, JSON.stringify(docs));
    } catch {}
  }
  const active = getActiveMetersCatalog();
  registryListeners.forEach((fn) => fn(active));
}

export function isBuiltInMeterId(meterId: string): boolean {
  return BUILT_IN_ID_SET.has(meterId);
}

/**
 * Merges the 18 default catalog meters with owner-onboarded custom meters
 * and built-in meter removal tombstones.
 */
export function getActiveMetersCatalog(): MeterDefinition[] {
  const overrideMap = new Map<string, MeterRegistryDoc>();
  cachedRegistryDocs.forEach((doc) => {
    overrideMap.set(doc.id, doc);
  });

  const activeBuiltIns: MeterDefinition[] = [];
  for (const base of METERS_CATALOG) {
    const ov = overrideMap.get(base.id);
    if (ov) {
      if (!ov.isRemoved) {
        activeBuiltIns.push({
          id: ov.id,
          name: ov.name,
          category: ov.category,
          meterNumber: ov.meterNumber,
          location: ov.location,
          unit: ov.unit,
          schedule: ov.schedule,
          notes: ov.notes,
          targetBaselineConsumption: ov.targetBaselineConsumption,
        });
      }
    } else {
      activeBuiltIns.push(base);
    }
  }

  const customMeters: MeterDefinition[] = cachedRegistryDocs
    .filter((doc) => !BUILT_IN_ID_SET.has(doc.id) && !doc.isRemoved)
    .map((doc) => ({
      id: doc.id,
      name: doc.name,
      category: doc.category,
      meterNumber: doc.meterNumber,
      location: doc.location,
      unit: doc.unit,
      schedule: doc.schedule,
      notes: doc.notes,
      targetBaselineConsumption: doc.targetBaselineConsumption,
    }));

  return [...activeBuiltIns, ...customMeters];
}

export function getRemovedBuiltInMeters(): MeterDefinition[] {
  const removedIds = new Set(
    cachedRegistryDocs
      .filter((doc) => BUILT_IN_ID_SET.has(doc.id) && doc.isRemoved)
      .map((doc) => doc.id)
  );
  return METERS_CATALOG.filter((m) => removedIds.has(m.id));
}

export function getActiveMeterMap(): Map<string, MeterDefinition> {
  return new Map(getActiveMetersCatalog().map((m) => [m.id, m]));
}

export function getActiveMeterById(meterId: string): MeterDefinition | undefined {
  const canonical = meterId === 'w-camp6' ? 'w-camp-6' : meterId;
  return (
    getActiveMetersCatalog().find((m) => m.id === canonical) ||
    METERS_CATALOG.find((m) => m.id === canonical)
  );
}

export function applyCloudMeterRegistryDocs(docs: MeterRegistryDoc[]): MeterDefinition[] {
  persistLocalRegistryDocs(docs);
  return getActiveMetersCatalog();
}

export function subscribeMeterRegistryChange(
  listener: (meters: MeterDefinition[]) => void
): () => void {
  registryListeners.push(listener);
  return () => {
    registryListeners = registryListeners.filter((l) => l !== listener);
  };
}

export function generateUniqueMeterId(
  name: string,
  category: MeterCategory
): string {
  const prefix =
    category === 'water_weekly'
      ? 'w'
      : category === 'water_daily_special'
        ? 'wd'
        : category === 'electricity_postpaid'
          ? 'ep'
          : 'et';

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);

  const baseId = `${prefix}-${slug || 'meter'}`;
  const existingIds = new Set([
    ...METERS_CATALOG.map((m) => m.id),
    ...cachedRegistryDocs.map((d) => d.id),
  ]);

  if (!existingIds.has(baseId)) return baseId;
  let counter = 2;
  while (existingIds.has(`${baseId}-${counter}`)) {
    counter += 1;
  }
  return `${baseId}-${counter}`;
}

export async function onboardNewMeter(input: {
  name: string;
  category: MeterCategory;
  location: string;
  meterNumber?: string;
  notes?: string;
  targetBaselineConsumption?: number;
}): Promise<{ meter: MeterDefinition; syncedToCloud: boolean }> {
  const unit: 'm³' | 'kWh' = input.category.startsWith('water') ? 'm³' : 'kWh';
  const schedule: MeterDefinition['schedule'] =
    input.category === 'water_daily_special'
      ? 'Daily (Day/Night)'
      : input.category === 'electricity_prepaid'
        ? 'On Token Purchase'
        : 'Monday Weekly';

  const meter: MeterDefinition = {
    id: generateUniqueMeterId(input.name, input.category),
    name: input.name.trim(),
    category: input.category,
    location: input.location.trim(),
    unit,
    schedule,
    ...(input.meterNumber?.trim() ? { meterNumber: input.meterNumber.trim() } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    ...(typeof input.targetBaselineConsumption === 'number' &&
    !Number.isNaN(input.targetBaselineConsumption)
      ? { targetBaselineConsumption: input.targetBaselineConsumption }
      : {}),
  };

  const newDoc: MeterRegistryDoc = {
    ...meter,
    isRemoved: false,
    isBuiltInOverride: false,
  };

  const nextDocs = [
    ...cachedRegistryDocs.filter((d) => d.id !== meter.id),
    newDoc,
  ];
  persistLocalRegistryDocs(nextDocs);

  let syncedToCloud = false;
  if (isCurrentAuthOwner()) {
    await upsertMeterRegistryDocToCloud(meter, {
      isRemoved: false,
      isBuiltInOverride: false,
    });
    syncedToCloud = true;
  }

  return { meter, syncedToCloud };
}

export async function removeMeterFromRegistry(
  meter: MeterDefinition
): Promise<{ syncedToCloud: boolean }> {
  const isBuiltIn = isBuiltInMeterId(meter.id);

  if (isBuiltIn) {
    const tombstone: MeterRegistryDoc = {
      ...meter,
      isRemoved: true,
      isBuiltInOverride: true,
    };
    const nextDocs = [
      ...cachedRegistryDocs.filter((d) => d.id !== meter.id),
      tombstone,
    ];
    persistLocalRegistryDocs(nextDocs);

    if (isCurrentAuthOwner()) {
      await upsertMeterRegistryDocToCloud(meter, {
        isRemoved: true,
        isBuiltInOverride: true,
      });
      return { syncedToCloud: true };
    }
    return { syncedToCloud: false };
  }

  // Custom meter: remove cleanly
  const nextDocs = cachedRegistryDocs.filter((d) => d.id !== meter.id);
  persistLocalRegistryDocs(nextDocs);

  if (isCurrentAuthOwner()) {
    await deleteCustomMeterDocFromCloud(meter.id);
    return { syncedToCloud: true };
  }
  return { syncedToCloud: false };
}

export async function restoreBuiltInMeter(
  meter: MeterDefinition
): Promise<{ syncedToCloud: boolean }> {
  const nextDocs = cachedRegistryDocs.filter((d) => d.id !== meter.id);
  persistLocalRegistryDocs(nextDocs);

  if (isCurrentAuthOwner()) {
    await deleteCustomMeterDocFromCloud(meter.id);
    return { syncedToCloud: true };
  }
  return { syncedToCloud: false };
}
