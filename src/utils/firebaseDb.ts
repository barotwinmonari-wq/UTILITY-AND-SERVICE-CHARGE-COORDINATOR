import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, User } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  deleteDoc,
  collection,
  query,
  limit,
  onSnapshot,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AppUser,
  GoogleSheetsConfig,
  MeterDefinition,
  MeterRegistryDoc,
  SharedWorkspaceLinkState,
} from '../types';

export const OWNER_EMAIL = 'utilityandservicechargecoordin@gmail.com';

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
const databaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
export const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
export const fbAuth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: fbAuth.currentUser?.uid,
      email: fbAuth.currentUser?.email,
      emailVerified: fbAuth.currentUser?.emailVerified,
      isAnonymous: fbAuth.currentUser?.isAnonymous,
      tenantId: fbAuth.currentUser?.tenantId,
      providerInfo:
        fbAuth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isOwnerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === OWNER_EMAIL;
}

export function isCurrentAuthOwner(user?: AppUser | User | null): boolean {
  const active = user || fbAuth.currentUser;
  if (!active || !active.email) return false;
  return isOwnerEmail(active.email);
}

// Startup connectivity verification probe
async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  testConnection();
}

const WORKSPACE_COLLECTION = 'workspace';
const WORKSPACE_CONFIG_DOC = 'config';
const WORKSPACE_PRIVATE_DOC = 'owner_private';
const METERS_COLLECTION = 'meters';

export async function fetchSharedWorkspaceConfig(): Promise<SharedWorkspaceLinkState | null> {
  const path = `${WORKSPACE_COLLECTION}/${WORKSPACE_CONFIG_DOC}`;
  try {
    const snap = await getDoc(doc(db, WORKSPACE_COLLECTION, WORKSPACE_CONFIG_DOC));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      isGoogleLinked: Boolean(data.isGoogleLinked),
      linkedAccountName: data.linkedAccountName || undefined,
      linkedAccountPhotoUrl: data.linkedAccountPhotoUrl || undefined,
      linkedAt: typeof data.linkedAt === 'number' ? data.linkedAt : undefined,
      spreadsheetId: data.spreadsheetId || '',
      spreadsheetUrl: data.spreadsheetUrl || '',
      spreadsheetTitle: data.spreadsheetTitle || '',
      autoSyncEnabled: data.autoSyncEnabled ?? true,
      syncLayout: data.syncLayout || 'per_meter_tabs',
      summarySheetName: data.summarySheetName || 'Overview Summary',
      includeEmptyMeters: data.includeEmptyMeters ?? true,
      worksheets: data.worksheets || {
        water_weekly: 'Weekly Water',
        water_daily_special: 'Special Daily Water',
        electricity_postpaid: 'Postpaid Electricity',
        electricity_prepaid: 'Prepaid Electricity',
      },
      meterWorksheets: data.meterWorksheets || {},
      appsScriptBridgeUrl: data.appsScriptBridgeUrl || '',
      sensoryCalendarId: data.sensoryCalendarId || 'primary',
      sensoryCalendarName: data.sensoryCalendarName || 'Primary Calendar',
      ebikeCalendarId: data.ebikeCalendarId || 'primary',
      ebikeCalendarName: data.ebikeCalendarName || 'Primary Calendar',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeSharedWorkspaceConfig(
  onData: (state: SharedWorkspaceLinkState | null) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `${WORKSPACE_COLLECTION}/${WORKSPACE_CONFIG_DOC}`;
  const ref = doc(db, WORKSPACE_COLLECTION, WORKSPACE_CONFIG_DOC);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data();
      onData({
        isGoogleLinked: Boolean(data.isGoogleLinked),
        linkedAccountName: data.linkedAccountName || undefined,
        linkedAccountPhotoUrl: data.linkedAccountPhotoUrl || undefined,
        linkedAt: typeof data.linkedAt === 'number' ? data.linkedAt : undefined,
        spreadsheetId: data.spreadsheetId || '',
        spreadsheetUrl: data.spreadsheetUrl || '',
        spreadsheetTitle: data.spreadsheetTitle || '',
        autoSyncEnabled: data.autoSyncEnabled ?? true,
        syncLayout: data.syncLayout || 'per_meter_tabs',
        summarySheetName: data.summarySheetName || 'Overview Summary',
        includeEmptyMeters: data.includeEmptyMeters ?? true,
        worksheets: data.worksheets || {
          water_weekly: 'Weekly Water',
          water_daily_special: 'Special Daily Water',
          electricity_postpaid: 'Postpaid Electricity',
          electricity_prepaid: 'Prepaid Electricity',
        },
        meterWorksheets: data.meterWorksheets || {},
        appsScriptBridgeUrl: data.appsScriptBridgeUrl || '',
        sensoryCalendarId: data.sensoryCalendarId || 'primary',
        sensoryCalendarName: data.sensoryCalendarName || 'Primary Calendar',
        ebikeCalendarId: data.ebikeCalendarId || 'primary',
        ebikeCalendarName: data.ebikeCalendarName || 'Primary Calendar',
      });
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  );
}

export async function fetchOwnerPrivateEmail(): Promise<string | null> {
  if (!isCurrentAuthOwner()) return null;
  const path = `${WORKSPACE_COLLECTION}/${WORKSPACE_PRIVATE_DOC}`;
  try {
    const snap = await getDoc(doc(db, WORKSPACE_COLLECTION, WORKSPACE_PRIVATE_DOC));
    if (!snap.exists()) return null;
    const data = snap.data();
    return typeof data.linkedEmail === 'string' ? data.linkedEmail : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

function cleanString(val: string | undefined | null, maxLen: number): string {
  return String(val || '').trim().slice(0, maxLen);
}

export async function saveSharedWorkspaceConfigToCloud(params: {
  isGoogleLinked: boolean;
  linkedAccountName?: string;
  linkedAccountPhotoUrl?: string;
  linkedAt?: number;
  linkedEmail?: string | null;
  sheetsConfig: GoogleSheetsConfig;
}): Promise<void> {
  const uid = fbAuth.currentUser?.uid;
  if (!uid || !isCurrentAuthOwner()) {
    throw new Error('Owner Google sign-in required to update shared workspace link.');
  }

  const configPath = `${WORKSPACE_COLLECTION}/${WORKSPACE_CONFIG_DOC}`;
  const payload: Record<string, unknown> = {
    isGoogleLinked: Boolean(params.isGoogleLinked),
    autoSyncEnabled: Boolean(params.sheetsConfig.autoSyncEnabled),
    syncLayout: params.sheetsConfig.syncLayout || 'per_meter_tabs',
    summarySheetName: cleanString(
      params.sheetsConfig.summarySheetName || 'Overview Summary',
      100
    ),
    includeEmptyMeters: Boolean(params.sheetsConfig.includeEmptyMeters ?? true),
    worksheets: params.sheetsConfig.worksheets,
    meterWorksheets: params.sheetsConfig.meterWorksheets || {},
    spreadsheetId: cleanString(params.sheetsConfig.spreadsheetId, 128),
    spreadsheetUrl: cleanString(params.sheetsConfig.spreadsheetUrl, 500),
    spreadsheetTitle: cleanString(params.sheetsConfig.spreadsheetTitle, 160),
    appsScriptBridgeUrl: cleanString(params.sheetsConfig.appsScriptBridgeUrl, 500),
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  };

  if (params.sheetsConfig.sensoryCalendarId) {
    payload.sensoryCalendarId = cleanString(params.sheetsConfig.sensoryCalendarId, 200);
  }
  if (params.sheetsConfig.sensoryCalendarName) {
    payload.sensoryCalendarName = cleanString(params.sheetsConfig.sensoryCalendarName, 160);
  }
  if (params.sheetsConfig.ebikeCalendarId) {
    payload.ebikeCalendarId = cleanString(params.sheetsConfig.ebikeCalendarId, 200);
  }
  if (params.sheetsConfig.ebikeCalendarName) {
    payload.ebikeCalendarName = cleanString(params.sheetsConfig.ebikeCalendarName, 160);
  }
  if (params.linkedAccountName) {
    payload.linkedAccountName = cleanString(params.linkedAccountName, 120);
  }
  if (params.linkedAccountPhotoUrl) {
    payload.linkedAccountPhotoUrl = cleanString(params.linkedAccountPhotoUrl, 500);
  }
  if (typeof params.linkedAt === 'number') {
    payload.linkedAt = params.linkedAt;
  }

  try {
    await setDoc(doc(db, WORKSPACE_COLLECTION, WORKSPACE_CONFIG_DOC), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, configPath);
  }

  if (params.linkedEmail) {
    const privPath = `${WORKSPACE_COLLECTION}/${WORKSPACE_PRIVATE_DOC}`;
    try {
      await setDoc(doc(db, WORKSPACE_COLLECTION, WORKSPACE_PRIVATE_DOC), {
        linkedEmail: cleanString(params.linkedEmail, 160),
        updatedByUid: uid,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privPath);
    }
  }
}

export function subscribeMeterRegistryDocs(
  onData: (docs: MeterRegistryDoc[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, METERS_COLLECTION), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: MeterRegistryDoc[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        if (typeof d.id === 'string' && typeof d.name === 'string') {
          items.push({
            id: d.id,
            name: d.name,
            category: d.category,
            meterNumber: d.meterNumber || undefined,
            location: d.location,
            unit: d.unit,
            schedule: d.schedule,
            notes: d.notes || undefined,
            targetBaselineConsumption:
              typeof d.targetBaselineConsumption === 'number'
                ? d.targetBaselineConsumption
                : undefined,
            isRemoved: Boolean(d.isRemoved),
            isBuiltInOverride: Boolean(d.isBuiltInOverride),
            createdByUid: d.createdByUid,
          });
        }
      });
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, METERS_COLLECTION);
      }
    }
  );
}

export async function upsertMeterRegistryDocToCloud(
  meter: MeterDefinition,
  options: { isRemoved: boolean; isBuiltInOverride: boolean }
): Promise<void> {
  const uid = fbAuth.currentUser?.uid;
  if (!uid || !isCurrentAuthOwner()) {
    throw new Error('Owner Google sign-in required to modify farm meters.');
  }

  const docPath = `${METERS_COLLECTION}/${meter.id}`;
  const ref = doc(db, METERS_COLLECTION, meter.id);

  try {
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : null;
    const createdAtValue =
      existingData && existingData.createdAt instanceof Timestamp
        ? existingData.createdAt
        : serverTimestamp();
    const createdByUid =
      existingData && typeof existingData.createdByUid === 'string'
        ? existingData.createdByUid
        : uid;

    const payload: Record<string, unknown> = {
      id: cleanString(meter.id, 128),
      name: cleanString(meter.name, 120),
      category: meter.category,
      location: cleanString(meter.location, 160),
      unit: meter.unit,
      schedule: meter.schedule,
      isRemoved: Boolean(options.isRemoved),
      isBuiltInOverride: Boolean(options.isBuiltInOverride),
      createdByUid,
      createdAt: createdAtValue,
      updatedAt: serverTimestamp(),
    };

    if (meter.meterNumber && meter.meterNumber.trim()) {
      payload.meterNumber = cleanString(meter.meterNumber, 64);
    }
    if (meter.notes && meter.notes.trim()) {
      payload.notes = cleanString(meter.notes, 300);
    }
    if (
      typeof meter.targetBaselineConsumption === 'number' &&
      !Number.isNaN(meter.targetBaselineConsumption)
    ) {
      payload.targetBaselineConsumption = meter.targetBaselineConsumption;
    }

    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      docPath
    );
  }
}

export async function deleteCustomMeterDocFromCloud(meterId: string): Promise<void> {
  if (!fbAuth.currentUser?.uid || !isCurrentAuthOwner()) {
    throw new Error('Owner Google sign-in required to delete meters.');
  }
  const docPath = `${METERS_COLLECTION}/${meterId}`;
  try {
    await deleteDoc(doc(db, METERS_COLLECTION, meterId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
