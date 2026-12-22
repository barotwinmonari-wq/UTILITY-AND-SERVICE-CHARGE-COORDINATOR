import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  EbikeBooking,
  GuideProfile,
  SensoryGardenBooking,
  SensoryPosSale,
  SensoryProduct,
} from '../types';
import {
  DEFAULT_GUIDES,
  DEFAULT_SENSORY_PRODUCTS,
} from '../data/experiencesCatalog';
import {
  db,
  fbAuth,
  handleFirestoreError,
  isCurrentAuthOwner,
  OperationType,
} from './firebaseDb';

const LS_GUIDES = 'sg_le_guides_v1';
const LS_SG_BOOKINGS = 'sg_bookings_v1';
const LS_SG_PRODUCTS = 'sg_products_v1';
const LS_SG_POS_SALES = 'sg_pos_sales_v1';
const LS_EBIKE_BOOKINGS = 'ebike_bookings_v1';
const LS_CAL_SETTINGS = 'sg_le_calendar_settings_v1';

export const EXPERIENCE_STORAGE_KEYS = {
  GUIDES: LS_GUIDES,
  SG_BOOKINGS: LS_SG_BOOKINGS,
  SG_PRODUCTS: LS_SG_PRODUCTS,
  SG_POS_SALES: LS_SG_POS_SALES,
  EBIKE_BOOKINGS: LS_EBIKE_BOOKINGS,
  CAL_SETTINGS: LS_CAL_SETTINGS,
} as const;

export interface CalendarMappingSettings {
  sensoryCalendarId: string;
  sensoryCalendarName: string;
  ebikeCalendarId: string;
  ebikeCalendarName: string;
}

export function getLocalCalendarMapping(): CalendarMappingSettings {
  try {
    const raw = localStorage.getItem(LS_CAL_SETTINGS);
    if (raw) return JSON.parse(raw);
  } catch {}
  return {
    sensoryCalendarId: 'primary',
    sensoryCalendarName: 'Primary Calendar',
    ebikeCalendarId: 'primary',
    ebikeCalendarName: 'Primary Calendar',
  };
}

export function saveLocalCalendarMapping(cfg: CalendarMappingSettings): void {
  try {
    localStorage.setItem(LS_CAL_SETTINGS, JSON.stringify(cfg));
  } catch {}
}

function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || `id_${Date.now()}`;
}

function cleanStr(val: string | undefined | null, maxLen: number): string {
  return String(val || '').trim().slice(0, maxLen);
}

function readLocalList<T>(key: string, fallback: T[]): T[] {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalList<T>(key: string, items: T[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {}
}

function canWriteFirestore(): boolean {
  const u = fbAuth.currentUser;
  return Boolean(u && u.uid && u.emailVerified);
}

// --- Guides ---

const DEFAULT_GUIDE_BY_ID = new Map<string, GuideProfile>(
  DEFAULT_GUIDES.map((g) => [g.id, g])
);

function normalizeGuideEntry(g: GuideProfile): GuideProfile {
  const canonical = DEFAULT_GUIDE_BY_ID.get(g.id);
  if (canonical) {
    return {
      ...g,
      name: canonical.name,
      divisions: [...canonical.divisions],
      isDefault: true,
    };
  }
  return g;
}

export function getLocalGuides(): GuideProfile[] {
  const stored = readLocalList<GuideProfile>(LS_GUIDES, []);
  const byId = new Map<string, GuideProfile>();
  DEFAULT_GUIDES.forEach((g) => byId.set(g.id, { ...g, divisions: [...g.divisions] }));
  stored.forEach((g) => {
    if (!g || typeof g.id !== 'string' || typeof g.name !== 'string') return;
    byId.set(g.id, normalizeGuideEntry(g));
  });
  const merged = Array.from(byId.values());
  if (stored.length > 0 && merged.length !== stored.length) {
    writeLocalList(LS_GUIDES, merged);
  }
  return merged;
}

export async function fetchAllGuides(): Promise<GuideProfile[]> {
  const local = getLocalGuides();
  try {
    const q = query(collection(db, 'guides'), limit(100));
    const snap = await getDocs(q);
    const byId = new Map<string, GuideProfile>();
    local.forEach((g) => byId.set(g.id, normalizeGuideEntry(g)));
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (typeof d.id === 'string' && typeof d.name === 'string') {
        const entry: GuideProfile = {
          id: d.id,
          name: d.name,
          divisions: Array.isArray(d.divisions)
            ? d.divisions
            : ['sensory_garden'],
          isActive: d.isActive ?? true,
          isDefault: Boolean(d.isDefault),
          createdByUid: d.createdByUid,
        };
        byId.set(d.id, normalizeGuideEntry(entry));
      }
    });
    const merged = Array.from(byId.values());
    writeLocalList(LS_GUIDES, merged);
    return merged;
  } catch {
    return local;
  }
}

export async function saveGuideProfile(guide: GuideProfile): Promise<GuideProfile[]> {
  const id = safeId(guide.id);
  const normalized: GuideProfile = { ...guide, id };
  const current = getLocalGuides();
  const idx = current.findIndex((g) => g.id === id || g.name.toLowerCase() === guide.name.trim().toLowerCase());
  const next = [...current];
  if (idx >= 0) next[idx] = normalized;
  else next.push(normalized);
  writeLocalList(LS_GUIDES, next);

  if (canWriteFirestore()) {
    const uid = fbAuth.currentUser!.uid;
    const ref = doc(db, 'guides', id);
    const docPath = `guides/${id}`;
    try {
      const existingSnap = await getDoc(ref);
      const existingData = existingSnap.exists() ? existingSnap.data() : null;
      await setDoc(ref, {
        id,
        name: cleanStr(normalized.name, 80),
        divisions: normalized.divisions.length ? normalized.divisions : ['sensory_garden', 'limuru_ebikes'],
        isActive: Boolean(normalized.isActive),
        isDefault: Boolean(normalized.isDefault),
        createdByUid: existingData?.createdByUid || uid,
        createdAt: existingData?.createdAt instanceof Timestamp ? existingData.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    }
  }
  return next;
}

// --- Sensory Garden Products ---

export function getLocalProducts(): SensoryProduct[] {
  const stored = readLocalList<SensoryProduct>(LS_SG_PRODUCTS, []);
  const byId = new Map<string, SensoryProduct>();
  DEFAULT_SENSORY_PRODUCTS.forEach((p) => byId.set(p.id, p));
  stored.forEach((p) => byId.set(p.id, p));
  return Array.from(byId.values());
}

export async function fetchAllProducts(): Promise<SensoryProduct[]> {
  const local = getLocalProducts();
  try {
    const q = query(collection(db, 'sg_products'), limit(150));
    const snap = await getDocs(q);
    const byId = new Map<string, SensoryProduct>();
    local.forEach((p) => byId.set(p.id, p));
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (typeof d.id === 'string' && typeof d.name === 'string') {
        byId.set(d.id, {
          id: d.id,
          name: d.name,
          category: d.category,
          unitLabel: d.unitLabel,
          priceKsh: Number(d.priceKsh || 0),
          stockQty: Number(d.stockQty || 0),
          lowStockThreshold: Number(d.lowStockThreshold || 5),
          variants: Array.isArray(d.variants) ? d.variants : undefined,
          variantStock: d.variantStock || undefined,
          notes: d.notes || undefined,
          isActive: d.isActive ?? true,
          lastRestockAt: typeof d.lastRestockAt === 'number' ? d.lastRestockAt : undefined,
          createdByUid: d.createdByUid,
        });
      }
    });
    const merged = Array.from(byId.values());
    writeLocalList(LS_SG_PRODUCTS, merged);
    return merged;
  } catch {
    return local;
  }
}

export async function upsertProduct(product: SensoryProduct): Promise<SensoryProduct[]> {
  const id = safeId(product.id);
  const normalized: SensoryProduct = { ...product, id };
  const current = getLocalProducts();
  const idx = current.findIndex((p) => p.id === id);
  const next = [...current];
  if (idx >= 0) next[idx] = normalized;
  else next.push(normalized);
  writeLocalList(LS_SG_PRODUCTS, next);

  if (canWriteFirestore()) {
    const uid = fbAuth.currentUser!.uid;
    const ref = doc(db, 'sg_products', id);
    const docPath = `sg_products/${id}`;
    try {
      const existingSnap = await getDoc(ref);
      const existingData = existingSnap.exists() ? existingSnap.data() : null;
      const payload: Record<string, unknown> = {
        id,
        name: cleanStr(normalized.name, 120),
        category: cleanStr(normalized.category, 60),
        unitLabel: cleanStr(normalized.unitLabel, 30),
        priceKsh: Number(normalized.priceKsh || 0),
        stockQty: Math.max(0, Number(normalized.stockQty || 0)),
        lowStockThreshold: Math.max(0, Number(normalized.lowStockThreshold || 0)),
        isActive: Boolean(normalized.isActive),
        createdByUid: existingData?.createdByUid || uid,
        createdAt: existingData?.createdAt instanceof Timestamp ? existingData.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (normalized.variants && normalized.variants.length > 0) {
        payload.variants = normalized.variants.slice(0, 20);
      }
      if (normalized.variantStock && Object.keys(normalized.variantStock).length > 0) {
        payload.variantStock = normalized.variantStock;
      }
      if (normalized.notes) {
        payload.notes = cleanStr(normalized.notes, 300);
      }
      if (typeof normalized.lastRestockAt === 'number') {
        payload.lastRestockAt = normalized.lastRestockAt;
      }
      await setDoc(ref, payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    }
  }
  return next;
}

export async function deleteProduct(
  product: SensoryProduct
): Promise<SensoryProduct[]> {
  return upsertProduct({
    ...product,
    isActive: false,
  });
}

// --- Sensory Garden Bookings ---

export function getLocalSensoryBookings(): SensoryGardenBooking[] {
  return readLocalList<SensoryGardenBooking>(LS_SG_BOOKINGS, []);
}

export async function fetchAllSensoryBookings(): Promise<SensoryGardenBooking[]> {
  const local = getLocalSensoryBookings();
  if (!canWriteFirestore()) return local;
  const uid = fbAuth.currentUser!.uid;
  try {
    const q = isCurrentAuthOwner()
      ? query(collection(db, 'sg_bookings'), limit(250))
      : query(collection(db, 'sg_bookings'), where('createdByUid', '==', uid), limit(250));
    const snap = await getDocs(q);
    const byId = new Map<string, SensoryGardenBooking>();
    local.forEach((b) => byId.set(b.id, b));
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      byId.set(d.id, {
        id: d.id,
        clientName: d.clientName,
        clientPhone: d.clientPhone,
        clientEmail: d.clientEmail,
        visitDate: d.visitDate,
        startTime: d.startTime,
        endTime: d.endTime,
        residencyStatus: d.residencyStatus,
        adultsCount: Number(d.adultsCount || 0),
        teensCount: Number(d.teensCount || 0),
        childrenCount: Number(d.childrenCount || 0),
        residentAdultsCount:
          typeof d.residentAdultsCount === 'number' ? d.residentAdultsCount : undefined,
        residentTeensCount:
          typeof d.residentTeensCount === 'number' ? d.residentTeensCount : undefined,
        residentChildrenCount:
          typeof d.residentChildrenCount === 'number' ? d.residentChildrenCount : undefined,
        nonResidentAdultsCount:
          typeof d.nonResidentAdultsCount === 'number' ? d.nonResidentAdultsCount : undefined,
        nonResidentTeensCount:
          typeof d.nonResidentTeensCount === 'number' ? d.nonResidentTeensCount : undefined,
        nonResidentChildrenCount:
          typeof d.nonResidentChildrenCount === 'number' ? d.nonResidentChildrenCount : undefined,
        totalGuests: Number(d.totalGuests || 0),
        totalAmountKsh: Number(d.totalAmountKsh || 0),
        assignedGuides: Array.isArray(d.assignedGuides) ? d.assignedGuides : [],
        perGuideShareKsh: Number(d.perGuideShareKsh || 0),
        status: d.status,
        paymentMethod: d.paymentMethod,
        source: d.source || 'direct',
        linkedEbikeBookingId: d.linkedEbikeBookingId,
        googleCalendarEventId: d.googleCalendarEventId,
        googleCalendarId: d.googleCalendarId,
        notes: d.notes,
        createdByUid: d.createdByUid,
        createdAtMs: d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now(),
      });
    });
    const merged = Array.from(byId.values()).sort((a, b) =>
      b.visitDate.localeCompare(a.visitDate)
    );
    writeLocalList(LS_SG_BOOKINGS, merged);
    return merged;
  } catch (err) {
    console.warn('Sensory bookings Firestore load warning:', err);
    return local;
  }
}

export async function upsertSensoryBooking(
  booking: SensoryGardenBooking
): Promise<SensoryGardenBooking[]> {
  const id = safeId(booking.id);
  const normalized: SensoryGardenBooking = { ...booking, id };
  const current = getLocalSensoryBookings();
  const idx = current.findIndex((b) => b.id === id);
  const next = [...current];
  if (idx >= 0) next[idx] = normalized;
  else next.unshift(normalized);
  next.sort((a, b) => b.visitDate.localeCompare(a.visitDate));
  writeLocalList(LS_SG_BOOKINGS, next);

  if (canWriteFirestore()) {
    const uid = fbAuth.currentUser!.uid;
    const ref = doc(db, 'sg_bookings', id);
    const docPath = `sg_bookings/${id}`;
    try {
      const existingSnap = await getDoc(ref);
      const existingData = existingSnap.exists() ? existingSnap.data() : null;
      const payload: Record<string, unknown> = {
        id,
        clientName: cleanStr(normalized.clientName, 120),
        visitDate: cleanStr(normalized.visitDate, 20),
        startTime: cleanStr(normalized.startTime, 10),
        endTime: cleanStr(normalized.endTime, 10),
        residencyStatus: normalized.residencyStatus,
        adultsCount: Math.max(0, Number(normalized.adultsCount || 0)),
        teensCount: Math.max(0, Number(normalized.teensCount || 0)),
        childrenCount: Math.max(0, Number(normalized.childrenCount || 0)),
        totalGuests: Math.max(1, Number(normalized.totalGuests || 1)),
        totalAmountKsh: Math.max(0, Number(normalized.totalAmountKsh || 0)),
        assignedGuides: normalized.assignedGuides.slice(0, 10),
        perGuideShareKsh: Math.max(0, Number(normalized.perGuideShareKsh || 0)),
        status: normalized.status,
        paymentMethod: normalized.paymentMethod,
        source: normalized.source,
        createdByUid: existingData?.createdByUid || uid,
        createdAt: existingData?.createdAt instanceof Timestamp ? existingData.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof normalized.residentAdultsCount === 'number') {
        payload.residentAdultsCount = Math.max(0, normalized.residentAdultsCount);
      }
      if (typeof normalized.residentTeensCount === 'number') {
        payload.residentTeensCount = Math.max(0, normalized.residentTeensCount);
      }
      if (typeof normalized.residentChildrenCount === 'number') {
        payload.residentChildrenCount = Math.max(0, normalized.residentChildrenCount);
      }
      if (typeof normalized.nonResidentAdultsCount === 'number') {
        payload.nonResidentAdultsCount = Math.max(0, normalized.nonResidentAdultsCount);
      }
      if (typeof normalized.nonResidentTeensCount === 'number') {
        payload.nonResidentTeensCount = Math.max(0, normalized.nonResidentTeensCount);
      }
      if (typeof normalized.nonResidentChildrenCount === 'number') {
        payload.nonResidentChildrenCount = Math.max(0, normalized.nonResidentChildrenCount);
      }
      if (normalized.clientPhone) payload.clientPhone = cleanStr(normalized.clientPhone, 40);
      if (normalized.clientEmail) payload.clientEmail = cleanStr(normalized.clientEmail, 160);
      if (normalized.linkedEbikeBookingId) payload.linkedEbikeBookingId = cleanStr(normalized.linkedEbikeBookingId, 128);
      if (normalized.googleCalendarEventId) payload.googleCalendarEventId = cleanStr(normalized.googleCalendarEventId, 200);
      if (normalized.googleCalendarId) payload.googleCalendarId = cleanStr(normalized.googleCalendarId, 200);
      if (normalized.notes) payload.notes = cleanStr(normalized.notes, 400);
      await setDoc(ref, payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    }
  }
  return next;
}

export async function removeSensoryBooking(id: string): Promise<SensoryGardenBooking[]> {
  const next = getLocalSensoryBookings().filter((b) => b.id !== id);
  writeLocalList(LS_SG_BOOKINGS, next);
  if (canWriteFirestore()) {
    const docPath = `sg_bookings/${id}`;
    try {
      await deleteDoc(doc(db, 'sg_bookings', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  }
  return next;
}

// --- Sensory POS Sales ---

export function getLocalPosSales(): SensoryPosSale[] {
  return readLocalList<SensoryPosSale>(LS_SG_POS_SALES, []);
}

export async function fetchAllPosSales(): Promise<SensoryPosSale[]> {
  const local = getLocalPosSales();
  if (!canWriteFirestore()) return local;
  const uid = fbAuth.currentUser!.uid;
  try {
    const q = isCurrentAuthOwner()
      ? query(collection(db, 'sg_pos_sales'), limit(250))
      : query(collection(db, 'sg_pos_sales'), where('createdByUid', '==', uid), limit(250));
    const snap = await getDocs(q);
    const byId = new Map<string, SensoryPosSale>();
    local.forEach((s) => byId.set(s.id, s));
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      byId.set(d.id, {
        id: d.id,
        saleDate: d.saleDate,
        customerName: d.customerName,
        items: Array.isArray(d.items) ? d.items : [],
        totalAmountKsh: Number(d.totalAmountKsh || 0),
        assignedGuides: Array.isArray(d.assignedGuides) ? d.assignedGuides : [],
        perGuideShareKsh: Number(d.perGuideShareKsh || 0),
        paymentMethod: d.paymentMethod,
        notes: d.notes,
        createdByUid: d.createdByUid,
        createdAtMs: d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now(),
      });
    });
    const merged = Array.from(byId.values()).sort((a, b) =>
      b.saleDate.localeCompare(a.saleDate)
    );
    writeLocalList(LS_SG_POS_SALES, merged);
    return merged;
  } catch (err) {
    console.warn('POS sales Firestore load warning:', err);
    return local;
  }
}

export async function createPosSaleRecord(
  sale: SensoryPosSale
): Promise<SensoryPosSale[]> {
  const id = safeId(sale.id);
  const normalized: SensoryPosSale = { ...sale, id };
  const current = getLocalPosSales();
  const next = [normalized, ...current].sort((a, b) =>
    b.saleDate.localeCompare(a.saleDate)
  );
  writeLocalList(LS_SG_POS_SALES, next);

  if (canWriteFirestore()) {
    const uid = fbAuth.currentUser!.uid;
    const ref = doc(db, 'sg_pos_sales', id);
    const docPath = `sg_pos_sales/${id}`;
    try {
      const payload: Record<string, unknown> = {
        id,
        saleDate: cleanStr(normalized.saleDate, 20),
        items: normalized.items.slice(0, 30),
        totalAmountKsh: Math.max(0, Number(normalized.totalAmountKsh || 0)),
        assignedGuides: normalized.assignedGuides.slice(0, 10),
        perGuideShareKsh: Math.max(0, Number(normalized.perGuideShareKsh || 0)),
        paymentMethod: normalized.paymentMethod,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (normalized.customerName) payload.customerName = cleanStr(normalized.customerName, 120);
      if (normalized.notes) payload.notes = cleanStr(normalized.notes, 300);
      await setDoc(ref, payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    }
  }
  return next;
}

// --- Limuru E-Bikes Bookings ---

export function getLocalEbikeBookings(): EbikeBooking[] {
  return readLocalList<EbikeBooking>(LS_EBIKE_BOOKINGS, []);
}

export async function fetchAllEbikeBookings(): Promise<EbikeBooking[]> {
  const local = getLocalEbikeBookings();
  if (!canWriteFirestore()) return local;
  const uid = fbAuth.currentUser!.uid;
  try {
    const q = isCurrentAuthOwner()
      ? query(collection(db, 'ebike_bookings'), limit(250))
      : query(collection(db, 'ebike_bookings'), where('createdByUid', '==', uid), limit(250));
    const snap = await getDocs(q);
    const byId = new Map<string, EbikeBooking>();
    local.forEach((b) => byId.set(b.id, b));
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      byId.set(d.id, {
        id: d.id,
        clientName: d.clientName,
        clientPhone: d.clientPhone,
        clientEmail: d.clientEmail,
        rideDate: d.rideDate,
        startTime: d.startTime,
        endTime: d.endTime,
        packageId: d.packageId,
        packageName: d.packageName,
        ratePerPersonKsh: Number(d.ratePerPersonKsh || 0),
        participantsCount: Number(d.participantsCount || 1),
        totalAmountKsh: Number(d.totalAmountKsh || 0),
        includesSensoryGardenTour: Boolean(d.includesSensoryGardenTour),
        linkedSensoryBookingId: d.linkedSensoryBookingId,
        sensoryCrossLinkShareKsh:
          typeof d.sensoryCrossLinkShareKsh === 'number'
            ? d.sensoryCrossLinkShareKsh
            : undefined,
        assignedGuides: Array.isArray(d.assignedGuides) ? d.assignedGuides : [],
        perGuideShareKsh: Number(d.perGuideShareKsh || 0),
        status: d.status,
        paymentMethod: d.paymentMethod,
        googleCalendarEventId: d.googleCalendarEventId,
        googleCalendarId: d.googleCalendarId,
        notes: d.notes,
        createdByUid: d.createdByUid,
        createdAtMs: d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now(),
      });
    });
    const merged = Array.from(byId.values()).sort((a, b) =>
      b.rideDate.localeCompare(a.rideDate)
    );
    writeLocalList(LS_EBIKE_BOOKINGS, merged);
    return merged;
  } catch (err) {
    console.warn('E-Bike bookings Firestore load warning:', err);
    return local;
  }
}

export async function upsertEbikeBooking(
  booking: EbikeBooking
): Promise<EbikeBooking[]> {
  const id = safeId(booking.id);
  const normalized: EbikeBooking = { ...booking, id };
  const current = getLocalEbikeBookings();
  const idx = current.findIndex((b) => b.id === id);
  const next = [...current];
  if (idx >= 0) next[idx] = normalized;
  else next.unshift(normalized);
  next.sort((a, b) => b.rideDate.localeCompare(a.rideDate));
  writeLocalList(LS_EBIKE_BOOKINGS, next);

  if (canWriteFirestore()) {
    const uid = fbAuth.currentUser!.uid;
    const ref = doc(db, 'ebike_bookings', id);
    const docPath = `ebike_bookings/${id}`;
    try {
      const existingSnap = await getDoc(ref);
      const existingData = existingSnap.exists() ? existingSnap.data() : null;
      const payload: Record<string, unknown> = {
        id,
        clientName: cleanStr(normalized.clientName, 120),
        rideDate: cleanStr(normalized.rideDate, 20),
        startTime: cleanStr(normalized.startTime, 10),
        endTime: cleanStr(normalized.endTime, 10),
        packageId: normalized.packageId,
        packageName: cleanStr(normalized.packageName, 120),
        ratePerPersonKsh: Math.max(0, Number(normalized.ratePerPersonKsh || 0)),
        participantsCount: Math.max(1, Number(normalized.participantsCount || 1)),
        totalAmountKsh: Math.max(0, Number(normalized.totalAmountKsh || 0)),
        includesSensoryGardenTour: Boolean(normalized.includesSensoryGardenTour),
        assignedGuides: normalized.assignedGuides.slice(0, 10),
        perGuideShareKsh: Math.max(0, Number(normalized.perGuideShareKsh || 0)),
        status: normalized.status,
        paymentMethod: normalized.paymentMethod,
        createdByUid: existingData?.createdByUid || uid,
        createdAt: existingData?.createdAt instanceof Timestamp ? existingData.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (normalized.clientPhone) payload.clientPhone = cleanStr(normalized.clientPhone, 40);
      if (normalized.clientEmail) payload.clientEmail = cleanStr(normalized.clientEmail, 160);
      if (normalized.linkedSensoryBookingId) payload.linkedSensoryBookingId = cleanStr(normalized.linkedSensoryBookingId, 128);
      if (typeof normalized.sensoryCrossLinkShareKsh === 'number') {
        payload.sensoryCrossLinkShareKsh = normalized.sensoryCrossLinkShareKsh;
      }
      if (normalized.googleCalendarEventId) payload.googleCalendarEventId = cleanStr(normalized.googleCalendarEventId, 200);
      if (normalized.googleCalendarId) payload.googleCalendarId = cleanStr(normalized.googleCalendarId, 200);
      if (normalized.notes) payload.notes = cleanStr(normalized.notes, 400);
      await setDoc(ref, payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    }
  }
  return next;
}

export async function removeEbikeBooking(id: string): Promise<EbikeBooking[]> {
  const next = getLocalEbikeBookings().filter((b) => b.id !== id);
  writeLocalList(LS_EBIKE_BOOKINGS, next);
  if (canWriteFirestore()) {
    const docPath = `ebike_bookings/${id}`;
    try {
      await deleteDoc(doc(db, 'ebike_bookings', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  }
  return next;
}

// --- Real-Time Firestore Subscriptions ---

export function sortEbikeBookingsList(list: EbikeBooking[]): EbikeBooking[] {
  return [...list].sort((a, b) => {
    const dateDiff = b.rideDate.localeCompare(a.rideDate);
    if (dateDiff !== 0) return dateDiff;
    return (b.createdAtMs || 0) - (a.createdAtMs || 0);
  });
}

export function sortSensoryBookingsList(
  list: SensoryGardenBooking[]
): SensoryGardenBooking[] {
  return [...list].sort((a, b) => {
    const dateDiff = b.visitDate.localeCompare(a.visitDate);
    if (dateDiff !== 0) return dateDiff;
    return (b.createdAtMs || 0) - (a.createdAtMs || 0);
  });
}

export function subscribeGuides(
  onData: (guides: GuideProfile[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'guides'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const byId = new Map<string, GuideProfile>();
      DEFAULT_GUIDES.forEach((g) =>
        byId.set(g.id, { ...g, divisions: [...g.divisions] })
      );
      getLocalGuides()
        .filter((g) => !g.createdByUid && !DEFAULT_GUIDE_BY_ID.has(g.id))
        .forEach((g) => byId.set(g.id, normalizeGuideEntry(g)));
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (typeof d.id === 'string' && typeof d.name === 'string') {
          byId.set(
            d.id,
            normalizeGuideEntry({
              id: d.id,
              name: d.name,
              divisions: Array.isArray(d.divisions)
                ? d.divisions
                : ['sensory_garden'],
              isActive: d.isActive ?? true,
              isDefault: Boolean(d.isDefault),
              createdByUid: d.createdByUid,
            })
          );
        }
      });
      const merged = Array.from(byId.values());
      writeLocalList(LS_GUIDES, merged);
      onData(merged);
    },
    (err) => {
      if (onError) onError(err);
      else console.warn('Guides realtime subscription warning:', err);
    }
  );
}

export function subscribeProducts(
  onData: (products: SensoryProduct[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'sg_products'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const byId = new Map<string, SensoryProduct>();
      DEFAULT_SENSORY_PRODUCTS.forEach((p) => byId.set(p.id, p));
      getLocalProducts()
        .filter((p) => !p.createdByUid)
        .forEach((p) => byId.set(p.id, p));
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (typeof d.id === 'string' && typeof d.name === 'string') {
          byId.set(d.id, {
            id: d.id,
            name: d.name,
            category: d.category,
            unitLabel: d.unitLabel,
            priceKsh: Number(d.priceKsh || 0),
            stockQty: Number(d.stockQty || 0),
            lowStockThreshold: Number(d.lowStockThreshold || 5),
            variants: Array.isArray(d.variants) ? d.variants : undefined,
            variantStock: d.variantStock || undefined,
            notes: d.notes || undefined,
            isActive: d.isActive ?? true,
            lastRestockAt:
              typeof d.lastRestockAt === 'number' ? d.lastRestockAt : undefined,
            createdByUid: d.createdByUid,
          });
        }
      });
      const merged = Array.from(byId.values());
      writeLocalList(LS_SG_PRODUCTS, merged);
      onData(merged);
    },
    (err) => {
      if (onError) onError(err);
      else console.warn('Products realtime subscription warning:', err);
    }
  );
}

export function subscribeSensoryBookings(
  onData: (bookings: SensoryGardenBooking[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!canWriteFirestore()) return () => {};
  const uid = fbAuth.currentUser!.uid;
  const q = isCurrentAuthOwner()
    ? query(collection(db, 'sg_bookings'), limit(250))
    : query(
        collection(db, 'sg_bookings'),
        where('createdByUid', '==', uid),
        limit(250)
      );
  return onSnapshot(
    q,
    (snap) => {
      const byId = new Map<string, SensoryGardenBooking>();
      getLocalSensoryBookings()
        .filter((b) => !b.createdByUid)
        .forEach((b) => byId.set(b.id, b));
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        byId.set(d.id, {
          id: d.id,
          clientName: d.clientName,
          clientPhone: d.clientPhone,
          clientEmail: d.clientEmail,
          visitDate: d.visitDate,
          startTime: d.startTime,
          endTime: d.endTime,
          residencyStatus: d.residencyStatus,
          adultsCount: Number(d.adultsCount || 0),
          teensCount: Number(d.teensCount || 0),
          childrenCount: Number(d.childrenCount || 0),
          residentAdultsCount:
            typeof d.residentAdultsCount === 'number' ? d.residentAdultsCount : undefined,
          residentTeensCount:
            typeof d.residentTeensCount === 'number' ? d.residentTeensCount : undefined,
          residentChildrenCount:
            typeof d.residentChildrenCount === 'number' ? d.residentChildrenCount : undefined,
          nonResidentAdultsCount:
            typeof d.nonResidentAdultsCount === 'number' ? d.nonResidentAdultsCount : undefined,
          nonResidentTeensCount:
            typeof d.nonResidentTeensCount === 'number' ? d.nonResidentTeensCount : undefined,
          nonResidentChildrenCount:
            typeof d.nonResidentChildrenCount === 'number' ? d.nonResidentChildrenCount : undefined,
          totalGuests: Number(d.totalGuests || 0),
          totalAmountKsh: Number(d.totalAmountKsh || 0),
          assignedGuides: Array.isArray(d.assignedGuides) ? d.assignedGuides : [],
          perGuideShareKsh: Number(d.perGuideShareKsh || 0),
          status: d.status,
          paymentMethod: d.paymentMethod,
          source: d.source || 'direct',
          linkedEbikeBookingId: d.linkedEbikeBookingId,
          googleCalendarEventId: d.googleCalendarEventId,
          googleCalendarId: d.googleCalendarId,
          notes: d.notes,
          createdByUid: d.createdByUid,
          createdAtMs:
            d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now(),
        });
      });
      const merged = sortSensoryBookingsList(Array.from(byId.values()));
      writeLocalList(LS_SG_BOOKINGS, merged);
      onData(merged);
    },
    (err) => {
      if (onError) onError(err);
      else console.warn('Sensory bookings realtime subscription warning:', err);
    }
  );
}

export function subscribePosSales(
  onData: (sales: SensoryPosSale[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!canWriteFirestore()) return () => {};
  const uid = fbAuth.currentUser!.uid;
  const q = isCurrentAuthOwner()
    ? query(collection(db, 'sg_pos_sales'), limit(250))
    : query(
        collection(db, 'sg_pos_sales'),
        where('createdByUid', '==', uid),
        limit(250)
      );
  return onSnapshot(
    q,
    (snap) => {
      const byId = new Map<string, SensoryPosSale>();
      getLocalPosSales()
        .filter((s) => !s.createdByUid)
        .forEach((s) => byId.set(s.id, s));
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        byId.set(d.id, {
          id: d.id,
          saleDate: d.saleDate,
          customerName: d.customerName,
          items: Array.isArray(d.items) ? d.items : [],
          totalAmountKsh: Number(d.totalAmountKsh || 0),
          assignedGuides: Array.isArray(d.assignedGuides) ? d.assignedGuides : [],
          perGuideShareKsh: Number(d.perGuideShareKsh || 0),
          paymentMethod: d.paymentMethod,
          notes: d.notes,
          createdByUid: d.createdByUid,
          createdAtMs:
            d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now(),
        });
      });
      const merged = Array.from(byId.values()).sort((a, b) => {
        const dateDiff = b.saleDate.localeCompare(a.saleDate);
        if (dateDiff !== 0) return dateDiff;
        return (b.createdAtMs || 0) - (a.createdAtMs || 0);
      });
      writeLocalList(LS_SG_POS_SALES, merged);
      onData(merged);
    },
    (err) => {
      if (onError) onError(err);
      else console.warn('POS sales realtime subscription warning:', err);
    }
  );
}

export function subscribeEbikeBookings(
  onData: (bookings: EbikeBooking[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!canWriteFirestore()) return () => {};
  const uid = fbAuth.currentUser!.uid;
  const q = isCurrentAuthOwner()
    ? query(collection(db, 'ebike_bookings'), limit(250))
    : query(
        collection(db, 'ebike_bookings'),
        where('createdByUid', '==', uid),
        limit(250)
      );
  return onSnapshot(
    q,
    (snap) => {
      const byId = new Map<string, EbikeBooking>();
      getLocalEbikeBookings()
        .filter((b) => !b.createdByUid)
        .forEach((b) => byId.set(b.id, b));
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        byId.set(d.id, {
          id: d.id,
          clientName: d.clientName,
          clientPhone: d.clientPhone,
          clientEmail: d.clientEmail,
          rideDate: d.rideDate,
          startTime: d.startTime,
          endTime: d.endTime,
          packageId: d.packageId,
          packageName: d.packageName,
          ratePerPersonKsh: Number(d.ratePerPersonKsh || 0),
          participantsCount: Number(d.participantsCount || 1),
          totalAmountKsh: Number(d.totalAmountKsh || 0),
          includesSensoryGardenTour: Boolean(d.includesSensoryGardenTour),
          linkedSensoryBookingId: d.linkedSensoryBookingId,
          sensoryCrossLinkShareKsh:
            typeof d.sensoryCrossLinkShareKsh === 'number'
              ? d.sensoryCrossLinkShareKsh
              : undefined,
          assignedGuides: Array.isArray(d.assignedGuides) ? d.assignedGuides : [],
          perGuideShareKsh: Number(d.perGuideShareKsh || 0),
          status: d.status,
          paymentMethod: d.paymentMethod,
          googleCalendarEventId: d.googleCalendarEventId,
          googleCalendarId: d.googleCalendarId,
          notes: d.notes,
          createdByUid: d.createdByUid,
          createdAtMs:
            d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now(),
        });
      });
      const merged = sortEbikeBookingsList(Array.from(byId.values()));
      writeLocalList(LS_EBIKE_BOOKINGS, merged);
      onData(merged);
    },
    (err) => {
      if (onError) onError(err);
      else console.warn('E-Bike bookings realtime subscription warning:', err);
    }
  );
}
