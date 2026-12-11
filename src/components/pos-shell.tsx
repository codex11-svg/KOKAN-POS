"use client";

import { liveQuery } from "dexie";
import {
  Activity,
  Archive,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Banknote,
  Bell,
  Bluetooth,
  Check,
  CheckCircle2,
  CircleDollarSign,
  ChevronDown,
  CircleAlert,
  CircleHelp,
  ClipboardList,
  Clock3,
  CreditCard,
  Download,
  FileText,
  History,
  Home,
  KeyRound,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  MessageCircle,
  Minus,
  Monitor,
  Package,
  Pencil,
  Phone,
  Plus,
  Printer,
  QrCode,
  Receipt,
  ScanLine,
  Search,
  Share2,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Star,
  SlidersHorizontal,
  Sparkles,
  Store,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
  UserRound,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { useBackgroundSync } from "@/hooks/useBackgroundSync";
import { useLocalData } from "@/hooks/useLocalData";
import {
  ACTIVE_CART_ID,
  CURRENT_SHOP_ID,
  DEMO_STORE_ID,
  createId,
  enqueueMutation,
  hashPin,
  localDb,
  resetDemoDatabase,
  type ActiveCart,
  type Customer,
  type FeatureFlag,
  type Invoice,
  type InvoiceItem,
  type OperationsPayload,
  type OperationsRecord,
  type OutboxMutation,
  type ParkedCart,
  type OrderType,
  type PaymentTender,
  type PaymentMode,
  type Product,
  type ShopProfile,
  type StaffMember,
  type StaffShift,
  type StaffRole,
} from "@/lib/db";
import { csvCell, formatDateTime, formatMoney, formatShortDate, startOfLocalDay } from "@/lib/format";
import { CameraScanner } from "@/components/camera-scanner";
import { OperationsView } from "@/components/operations-view";
import { OwnerInsights } from "@/components/owner-insights";
import { RestockPlanner } from "@/components/restock-planner";
import { OwnerWorkbench } from "@/components/owner-workbench";
import { AdminMarginReview } from "@/components/admin-margin-review";
import { OwnerGrowthWorkflows, OwnerWorkflowPulse, resetOwnerWorkflowProgress } from "@/components/owner-growth-workflows";
import { OwnerPinModal } from "@/components/owner-pin-modal";
import { AccessPortal } from "@/components/access-portal";
import { KokanMark } from "@/components/kokan-mark";
import { getSupabaseClient, type AccountAccess } from "@/lib/supabase";
import type { Session } from "@supabase/supabase-js";

type View = "pos" | "admin" | "inventory" | "customers" | "reports" | "operations" | "team" | "growth" | "settings";
type ToastKind = "success" | "error" | "info";

interface ToastMessage {
  id: number;
  message: string;
  kind: ToastKind;
}

interface ProductDraft {
  name: string;
  barcode: string;
  category: string;
  unit: string;
  sellingPrice: string;
  costPrice: string;
  stockQty: string;
}

interface ProductImportRow {
  name: string;
  barcode: string | null;
  category: string;
  unit: string;
  sellingPrice: number;
  costPrice: number;
  stockQty: number;
}

interface CustomerDraft {
  name: string;
  phone: string;
}

interface StaffDraft {
  name: string;
  role: "admin" | "cashier";
  pin: string;
  hourlyRate: string;
}

interface OwnerPinDraft {
  currentPin: string;
  newPin: string;
  confirmation: string;
}

const emptyCart = (): ActiveCart => ({
  id: ACTIVE_CART_ID,
  items: [],
  customerId: null,
  discount: 0,
  updatedAt: Date.now(),
});

const categoryStyles: Record<string, { emoji: string; color: string }> = {
  Grocery: { emoji: "🌾", color: "wheat" },
  Dairy: { emoji: "🥛", color: "blue" },
  Snacks: { emoji: "🥨", color: "peach" },
  Beverages: { emoji: "🥭", color: "mint" },
  Bakery: { emoji: "🥖", color: "rose" },
  Household: { emoji: "🧼", color: "lavender" },
};

const navigation: { key: View; label: string; icon: typeof ShoppingCart; badge?: string }[] = [
  { key: "pos", label: "Checkout", icon: ShoppingCart, badge: "F1" },
  { key: "admin", label: "Admin", icon: LayoutDashboard },
  { key: "inventory", label: "Inventory", icon: Package },
  { key: "customers", label: "Customers", icon: Users },
  { key: "reports", label: "Reports", icon: BarChart3 },
  { key: "operations", label: "Operations", icon: ClipboardList },
  { key: "team", label: "Team & hours", icon: Clock3 },
  { key: "growth", label: "Growth workflows", icon: Sparkles },
  { key: "settings", label: "Settings", icon: Settings },
];

const pageTitles: Record<View, { eyebrow: string; title: string; subtitle: string }> = {
  pos: { eyebrow: "DAILY OPERATIONS", title: "Checkout", subtitle: "A quicker checkout, even when the internet takes a break." },
  admin: { eyebrow: "SHOP OVERVIEW", title: "Admin dashboard", subtitle: "Your shop at a glance, with the tools you need close by." },
  inventory: { eyebrow: "YOUR CATALOG", title: "Inventory", subtitle: "Keep every shelf, price and stock count in sync." },
  customers: { eyebrow: "YOUR COMMUNITY", title: "Customers", subtitle: "Good service today. A little khata for tomorrow." },
  reports: { eyebrow: "THE BIG PICTURE", title: "Reports", subtitle: "A clear view of how your shop is doing." },
  operations: { eyebrow: "THE DAILY SHOP RHYTHM", title: "Shop operations", subtitle: "Stock counts, purchases, cash, expenses and customer collections." },
  team: { eyebrow: "YOUR PEOPLE", title: "Team & attendance", subtitle: "Review shifts and estimated gross pay from this device." },
  growth: { eyebrow: "OWNER PLAYBOOK", title: "Growth workflows", subtitle: "50 practical routines to help you run a healthier shop." },
  settings: { eyebrow: "MADE FOR YOUR SHOP", title: "Settings", subtitle: "Your shop, your rules, your local-first setup." },
};

const featureFallbacks = [
  { id: "enable_khata", key: "enable_khata", label: "Khata ledger", description: "Let trusted customers buy now and settle later.", enabled: true, updatedAt: 0, synced: 0 as const },
  { id: "enable_gst", key: "enable_gst", label: "GST tools", description: "Show GST-ready sales summaries and receipt fields.", enabled: false, updatedAt: 0, synced: 0 as const },
  { id: "enable_thermal_print", key: "enable_thermal_print", label: "Thermal printing", description: "Connect an ESC/POS Bluetooth receipt printer.", enabled: true, updatedAt: 0, synced: 0 as const },
  { id: "enable_camera_scan", key: "enable_camera_scan", label: "Camera scanner", description: "Use your device camera to read product barcodes.", enabled: true, updatedAt: 0, synced: 0 as const },
];

const demoAccess: Extract<AccountAccess, { status: "active" }> = {
  status: "active",
  storeId: DEMO_STORE_ID,
  storeName: "Kokan Demo Store",
  ownerName: "Asha Sawant",
  phone: "+91 98765 43210",
  area: "Ratnagiri, Maharashtra",
  ownerPinHash: null,
  features: {},
  userName: "Demo account",
};

const demoModeStorageKey = "kokan-pos-demo-mode";
const demoModeChangeEvent = "kokan-pos-demo-mode-change";

function subscribeToDemoMode(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(demoModeChangeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(demoModeChangeEvent, onChange);
  };
}

function getStoredDemoMode(): boolean {
  return window.localStorage.getItem(demoModeStorageKey) === "1";
}

function getServerDemoMode(): boolean {
  return false;
}

function categoryStyle(category: string) {
  return categoryStyles[category] ?? { emoji: "🛍️", color: "mint" };
}

function productEmoji(product: Product): string {
  const name = product.name.toLocaleLowerCase();
  const icons: [RegExp, string][] = [
    [/milk|dairy|curd|yogurt|paneer|cheese/, "🥛"],
    [/poha|rice|grain|wheat|flour|atta/, "🌾"],
    [/jaggery|gur|gud|sugar|honey/, "🍯"],
    [/biscuit|cookie|cracker/, "🍪"],
    [/masala|spice|chilli|pepper/, "🌶️"],
    [/juice|mango|fruit/, "🥭"],
    [/egg/, "🥚"],
    [/wafer|chips|snack/, "🍟"],
    [/tea|chai|coffee/, "🍵"],
    [/water|pani/, "💧"],
    [/bread|pav|bakery/, "🍞"],
    [/oil|tel/, "🫒"],
    [/soap|clean|detergent/, "🧼"],
  ];
  return icons.find(([pattern]) => pattern.test(name))?.[1] ?? categoryStyle(product.category).emoji;
}

const regionalProductAliases: [RegExp, string[]][] = [
  [/poha|flattened rice/, ["poha", "pohay", "aval", "पोहे", "पोहा"]],
  [/potato|batata|wafers/, ["batata", "aloo", "आलू", "बटाटा"]],
  [/onion|kanda/, ["kanda", "pyaz", "कांदा", "प्याज"]],
  [/milk|dairy|curd/, ["doodh", "दूध", "दही"]],
  [/jaggery|gur|gud/, ["gul", "gud", "गूळ", "गुळ", "गुड़"]],
  [/mango|juice/, ["aam", "amba", "आम", "आंबा"]],
  [/tea|chai/, ["chai", "chaha", "चहा", "चाय"]],
  [/bread|pav/, ["pav", "paav", "पाव"]],
  [/egg/, ["anda", "ande", "अंडा", "अंडे"]],
  [/oil|tel/, ["tel", "तेल"]],
  [/water|pani/, ["pani", "पाणी", "पानी"]],
];

function matchesProductSearch(product: Product, term: string): boolean {
  if (!term) return true;
  const name = product.name.toLocaleLowerCase();
  const category = product.category.toLocaleLowerCase();
  if (name.includes(term) || category.includes(term) || (product.barcode ?? "").toLocaleLowerCase().includes(term)) return true;
  if (term.length < 2) return false;
  return regionalProductAliases.some(([productPattern, aliases]) =>
    productPattern.test(`${name} ${category}`) && aliases.some((alias) => alias.startsWith(term) || term.startsWith(alias)),
  );
}

function usesMeasuredQuantity(product: Product): boolean {
  return /^(kg|g|l|ml|litre|liter)$/i.test(product.unit.trim());
}

function parseProductCsv(csv: string): ProductImportRow[] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  const source = csv.replace(/^\uFEFF/, "");
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ",") {
      record.push(field);
      field = "";
    } else if (character === "\n") {
      record.push(field.replace(/\r$/, ""));
      if (record.some((value) => value.trim())) records.push(record);
      record = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  record.push(field.replace(/\r$/, ""));
  if (record.some((value) => value.trim())) records.push(record);
  const headers = records.shift()?.map((header) => header.trim().toLocaleLowerCase().replace(/[\s_-]+/g, "")) ?? [];
  const findHeader = (...names: string[]) => headers.findIndex((header) => names.includes(header));
  const columns = {
    name: findHeader("product", "name", "productname"),
    barcode: findHeader("barcode", "sku"),
    category: findHeader("category"),
    unit: findHeader("unit"),
    sellingPrice: findHeader("sellingprice", "price"),
    costPrice: findHeader("costprice", "cost"),
    stockQty: findHeader("stock", "stockqty", "quantity"),
  };
  if (columns.name < 0 || columns.sellingPrice < 0 || columns.costPrice < 0 || columns.stockQty < 0) {
    throw new Error("CSV needs Product, Stock, Selling price, and Cost price columns. Export a template to see the format.");
  }
  if (records.length === 0) throw new Error("CSV has a header but no product rows.");
  return records.map((values, index) => {
    const rowNumber = index + 2;
    const value = (column: number, fallback = "") => column < 0 ? fallback : values[column]?.trim() ?? fallback;
    const numeric = (column: number, label: string) => {
      const raw = value(column);
      const parsed = Number(raw);
      if (!raw || !Number.isFinite(parsed) || parsed < 0) throw new Error(`Row ${rowNumber}: ${label} must be a non-negative number.`);
      return parsed;
    };
    const name = value(columns.name);
    if (!name) throw new Error(`Row ${rowNumber}: product name is required.`);
    return {
      name,
      barcode: value(columns.barcode) || null,
      category: value(columns.category, "Grocery") || "Grocery",
      unit: value(columns.unit, "unit") || "unit",
      sellingPrice: numeric(columns.sellingPrice, "Selling price"),
      costPrice: numeric(columns.costPrice, "Cost price"),
      stockQty: numeric(columns.stockQty, "Stock"),
    };
  });
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function getPaymentLabel(mode: PaymentMode): string {
  return mode === "upi" ? "UPI" : mode === "khata" ? "Khata" : mode === "split" ? "Split tender" : "Cash";
}

interface BluetoothCharacteristicLike {
  writeValue?: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
}

interface BluetoothServiceLike {
  getCharacteristic: (uuid: string) => Promise<BluetoothCharacteristicLike>;
}

interface BluetoothServerLike {
  getPrimaryService: (uuid: string) => Promise<BluetoothServiceLike>;
}

interface BluetoothDeviceLike {
  gatt?: { connect: () => Promise<BluetoothServerLike> };
}

interface BluetoothApiLike {
  requestDevice: (options: { acceptAllDevices: boolean; optionalServices: string[] }) => Promise<BluetoothDeviceLike>;
}

export function PosShell() {
  const supabase = getSupabaseClient();
  const [demoModeOverride, setDemoModeOverride] = useState<boolean | null>(null);
  const storedDemoMode = useSyncExternalStore(subscribeToDemoMode, getStoredDemoMode, getServerDemoMode);
  const demoMode = demoModeOverride ?? storedDemoMode;
  const [session, setSession] = useState<Session | null>(null);
  const [authInitialized, setAuthInitialized] = useState(false);
  const authReady = !supabase || authInitialized;
  const [account, setAccount] = useState<AccountAccess | null>(null);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const activeAccess = demoMode ? demoAccess : account?.status === "active" ? account : null;
  const activeStoreId = demoMode ? DEMO_STORE_ID : activeAccess?.storeId ?? null;
  const activeStoreName = activeAccess?.storeName;
  const activeOwnerName = activeAccess?.ownerName;
  const activeArea = activeAccess?.area;
  const activePhone = activeAccess?.phone;
  const initialShop = useMemo(
    () => activeStoreId && !demoMode
      ? {
          shopName: activeStoreName ?? "",
          ownerName: activeOwnerName ?? "",
          area: activeArea ?? "",
          phone: activePhone ?? "",
          upiId: "",
        }
      : undefined,
    [activeArea, activeOwnerName, activePhone, activeStoreId, activeStoreName, demoMode],
  );
  const { shop, products, customers, invoices, flags, staff, shifts, operations, parkedCarts, favoriteProducts, ready, error } = useLocalData(
    activeStoreId !== null,
    activeStoreId,
    initialShop,
    activeAccess?.ownerPinHash,
  );
  const [simulateOffline, setSimulateOffline] = useState(false);
  const sync = useBackgroundSync(ready && activeAccess !== null && !demoMode, activeAccess?.storeId ?? null, simulateOffline);
  const [activeView, setActiveView] = useState<View>("pos");
  const [cart, setCart] = useState<ActiveCart>(emptyCart);
  const [search, setSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const filteredProductsRef = useRef<Product[]>([]);
  const [keyboardProductIndex, setKeyboardProductIndex] = useState(0);
  const [keyboardSelectionActive, setKeyboardSelectionActive] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [categoryOrders, setCategoryOrders] = useState<Record<string, string[]>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const saved = window.localStorage.getItem("kokan-pos-category-order");
      const parsed: unknown = saved ? JSON.parse(saved) : {};
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
      const orders: Record<string, string[]> = {};
      for (const [storeId, order] of Object.entries(parsed)) {
        if (Array.isArray(order) && order.every((category) => typeof category === "string")) orders[storeId] = order;
      }
      return orders;
    } catch {
      return {};
    }
  });
  const categoryOrder = useMemo(() => categoryOrders[activeStoreId ?? "local"] ?? [], [activeStoreId, categoryOrders]);
  const [categoryReorderMode, setCategoryReorderMode] = useState(false);
  const [themeMode, setThemeMode] = useState<"light" | "dark" | "high-contrast">(() => {
    if (typeof window === "undefined") return "light";
    const saved = window.localStorage.getItem("kokan-pos-theme");
    return saved === "dark" || saved === "high-contrast" ? saved : "light";
  });
  const [language, setLanguage] = useState<"English" | "Marathi" | "Hindi">(() => {
    if (typeof window === "undefined") return "English";
    const saved = window.localStorage.getItem("kokan-pos-language");
    return saved === "Marathi" || saved === "Hindi" ? saved : "English";
  });
  useEffect(() => {
    document.documentElement.dataset.posTheme = themeMode;
    document.documentElement.dataset.posLanguage = language;
    try {
      window.localStorage.setItem("kokan-pos-theme", themeMode);
      window.localStorage.setItem("kokan-pos-language", language);
    } catch {
      // Theme and language preferences remain active for this tab.
    }
  }, [language, themeMode]);
  const [gridDensity, setGridDensity] = useState<"comfortable" | "compact">(() => {
    if (typeof window === "undefined") return "comfortable";
    try {
      return window.localStorage.getItem("kokan-pos-grid-density") === "compact" ? "compact" : "comfortable";
    } catch {
      return "comfortable";
    }
  });
  const [quantityModalProduct, setQuantityModalProduct] = useState<Product | null>(null);
  const [quantityInput, setQuantityInput] = useState("");
  const [customItemOpen, setCustomItemOpen] = useState(false);
  const [customItemName, setCustomItemName] = useState("");
  const [customItemPrice, setCustomItemPrice] = useState("");
  const [customItemQuantity, setCustomItemQuantity] = useState("1");
  const [customItemUnit, setCustomItemUnit] = useState("item");
  const [inventorySearch, setInventorySearch] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [continuousScan, setContinuousScan] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [customerHistoryOpen, setCustomerHistoryOpen] = useState(false);
  const [recentReceiptsOpen, setRecentReceiptsOpen] = useState(false);
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [customerLookup, setCustomerLookup] = useState("");
  const [discountOpen, setDiscountOpen] = useState(false);
  const [paymentMode, setPaymentMode] = useState<PaymentMode | null>(null);
  const [cashGiven, setCashGiven] = useState("");
  const [splitCash, setSplitCash] = useState("");
  const [splitUpi, setSplitUpi] = useState("");
  const [splitKhata, setSplitKhata] = useState("");
  const [orderType, setOrderType] = useState<OrderType>("counter");
  const [saleSaving, setSaleSaving] = useState(false);
  const [successfulInvoice, setSuccessfulInvoice] = useState<Invoice | null>(null);
  const [invoiceActionBusy, setInvoiceActionBusy] = useState(false);
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [pendingAdminView, setPendingAdminView] = useState<View>("inventory");
  const [quickCreatePending, setQuickCreatePending] = useState(false);
  const [roleSwitcherOpen, setRoleSwitcherOpen] = useState(false);
  const [demoResetConfirmOpen, setDemoResetConfirmOpen] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [pinChangeOpen, setPinChangeOpen] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productInitialName, setProductInitialName] = useState("");
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [printerBusy, setPrinterBusy] = useState(false);
  const [signedInStaff, setSignedInStaff] = useState<StaffMember | null>(null);
  const [staffLoginName, setStaffLoginName] = useState("");
  const [staffLoginPin, setStaffLoginPin] = useState("");
  const [staffLoginError, setStaffLoginError] = useState("");
  const [staffLoginAttempts, setStaffLoginAttempts] = useState(0);
  const [staffLoginLockedUntil, setStaffLoginLockedUntil] = useState(0);
  useEffect(() => {
    if (!ready || !activeStoreId) return;
    const key = `kokan-pos-active-staff:${activeStoreId}`;
    if (!signedInStaff) {
      const storedId = window.localStorage.getItem(key);
      if (storedId) {
        const restored = staff.find((member) => member.id === storedId && member.active);
        if (restored) void Promise.resolve().then(() => setSignedInStaff(restored));
      }
    } else {
      window.localStorage.setItem(key, signedInStaff.id);
    }
  }, [activeStoreId, ready, signedInStaff, staff]);

  const refreshAccount = useCallback(async () => {
    if (!supabase || !session) return;
    setAccountLoading(true);
    setAccountError(null);
    try {
      const { data, error: functionError } = await supabase.functions.invoke("platform-api", {
        body: { action: "account" },
      });
      if (functionError) throw functionError;
      if (!data || typeof data.status !== "string") throw new Error("The access service returned an invalid response.");
      const currentAccount = data as AccountAccess;
      setAccount(currentAccount);
      if (currentAccount.status === "active") {
        window.localStorage.setItem(`kokan-pos-access:${session.user.id}`, JSON.stringify(currentAccount));
      } else {
        window.localStorage.removeItem(`kokan-pos-access:${session.user.id}`);
      }
    } catch (accountLookupError) {
      const cachedAccess = window.localStorage.getItem(`kokan-pos-access:${session.user.id}`);
      if (cachedAccess) {
        try {
          const parsed = JSON.parse(cachedAccess) as AccountAccess;
          if (parsed.status === "active" && typeof parsed.storeId === "string" && parsed.storeId.length > 0) {
            setAccount(parsed);
            setAccountError(null);
            return;
          }
        } catch {
          window.localStorage.removeItem(`kokan-pos-access:${session.user.id}`);
        }
      }
      setAccount(null);
      setAccountError(accountLookupError instanceof Error ? accountLookupError.message : "Store access could not be checked.");
    } finally {
      setAccountLoading(false);
    }
  }, [session, supabase]);

  useEffect(() => {
    if (!supabase) {
      return;
    }
    let active = true;
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setAccountError(sessionError.message);
      setSession(data.session);
      setAuthInitialized(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAccount(null);
      setAccountError(null);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (authReady && session && !demoMode) void Promise.resolve().then(refreshAccount);
  }, [authReady, demoMode, refreshAccount, session]);

  useEffect(() => {
    if (!session || !activeAccess || demoMode) return;
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refreshAccount();
    };
    const timer = window.setInterval(refreshWhenVisible, 60_000);
    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("online", refreshWhenVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("online", refreshWhenVisible);
    };
  }, [activeAccess, demoMode, refreshAccount, session]);

  const exitDemoMode = () => {
    setDemoModeOverride(false);
    window.localStorage.removeItem(demoModeStorageKey);
    window.localStorage.removeItem(`kokan-pos-active-staff:${DEMO_STORE_ID}`);
    window.dispatchEvent(new Event(demoModeChangeEvent));
    setSignedInStaff(null);
    setAdminUnlocked(false);
    setActiveView("pos");
  };

  const enterDemoMode = () => {
    setDemoModeOverride(true);
    window.localStorage.setItem(demoModeStorageKey, "1");
    window.dispatchEvent(new Event(demoModeChangeEvent));
  };

  const showToast = useCallback((message: string, kind: ToastKind = "success") => {
    setToast({ id: Date.now(), message, kind });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const resetDemoMode = async () => {
    setDemoResetConfirmOpen(false);
    try {
      resetOwnerWorkflowProgress(DEMO_STORE_ID);
      await resetDemoDatabase();
      window.location.reload();
    } catch (resetError) {
      showToast(resetError instanceof Error ? `Demo data could not be reset: ${resetError.message}` : "Demo data could not be reset.", "error");
    }
  };

  const parkCurrentCart = useCallback(async () => {
    if (cart.items.length === 0) return;
    const now = Date.now();
    const customerName = customers.find((customer) => customer.id === cart.customerId)?.name;
    const parked: ParkedCart = {
      id: createId(),
      label: customerName || `Ticket · ${new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" }).format(now)}`,
      cart: { ...cart, id: ACTIVE_CART_ID, updatedAt: now },
      createdAt: now,
      updatedAt: now,
    };
    const clearedCart: ActiveCart = { id: ACTIVE_CART_ID, items: [], customerId: null, discount: 0, updatedAt: now };
    try {
      await localDb.transaction("rw", [localDb.parked_carts, localDb.active_cart], async () => {
        await localDb.parked_carts.add(parked);
        await localDb.active_cart.put(clearedCart);
      });
      setCart(clearedCart);
      setMobileCartOpen(false);
      showToast("Ticket parked. You can pick it up any time.");
    } catch (parkError) {
      showToast(parkError instanceof Error ? `Ticket could not be parked: ${parkError.message}` : "Ticket could not be parked.", "error");
    }
  }, [cart, customers, showToast]);

  const resumeParkedCart = useCallback(async (parked: ParkedCart) => {
    const now = Date.now();
    const currentParked: ParkedCart | null = cart.items.length > 0
      ? {
          id: createId(),
          label: customers.find((customer) => customer.id === cart.customerId)?.name
            || `Ticket · ${new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" }).format(now)}`,
          cart: { ...cart, id: ACTIVE_CART_ID, updatedAt: now },
          createdAt: now,
          updatedAt: now,
        }
      : null;
    const resumedCart: ActiveCart = { ...parked.cart, id: ACTIVE_CART_ID, updatedAt: now };
    try {
      await localDb.transaction("rw", [localDb.parked_carts, localDb.active_cart], async () => {
        if (currentParked) await localDb.parked_carts.add(currentParked);
        await localDb.parked_carts.delete(parked.id);
        await localDb.active_cart.put(resumedCart);
      });
      setCart(resumedCart);
      setMobileCartOpen(true);
      showToast(currentParked ? "Ticket switched. Your previous ticket was parked." : "Parked ticket restored.");
    } catch (resumeError) {
      showToast(resumeError instanceof Error ? `Ticket could not be restored: ${resumeError.message}` : "Ticket could not be restored.", "error");
    }
  }, [cart, customers, showToast]);

  const signInStaff = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (Date.now() < staffLoginLockedUntil) {
      setStaffLoginError("Too many attempts. Please wait before trying again.");
      return;
    }
    const name = staffLoginName.trim().toLocaleLowerCase();
    const candidate = staff.find((member) => member.active && member.name.trim().toLocaleLowerCase() === name);
    if (!candidate || candidate.pinHash !== await hashPin(staffLoginPin)) {
      const attempts = staffLoginAttempts + 1;
      setStaffLoginAttempts(attempts);
      setStaffLoginPin("");
      if (attempts >= 5) {
        setStaffLoginLockedUntil(Date.now() + 30_000);
        setStaffLoginAttempts(0);
        setStaffLoginError("Too many attempts. Sign-in is paused for 30 seconds.");
      } else {
        setStaffLoginError("Name or PIN didn’t match. Check your details and try again.");
      }
      return;
    }
    try {
      const openShift = await localDb.staff_shifts
        .where("staffId")
        .equals(candidate.id)
        .filter((shift) => shift.endedAt === null)
        .first();
      if (!openShift) {
        const startedAt = Date.now();
        const shift: StaffShift = {
          id: createId(),
          staffId: candidate.id,
          staffName: candidate.name,
          startedAt,
          endedAt: null,
          hourlyRate: Math.max(0, candidate.hourlyRate ?? 0),
          updatedAt: startedAt,
          synced: 0,
        };
        await localDb.transaction("rw", [localDb.staff_shifts, localDb.outbox_queue], async () => {
          await localDb.staff_shifts.add(shift);
          await enqueueMutation("UPSERT_STAFF_SHIFT", shift);
        });
      }
      setSignedInStaff(candidate);
      setStaffLoginPin("");
      setStaffLoginError("");
      setStaffLoginAttempts(0);
      setAdminUnlocked(false);
      setActiveView("pos");
      showToast(openShift ? `Welcome back, ${candidate.name}. Your shift is still running.` : `Shift started for ${candidate.name}.`);
    } catch (loginError) {
      setStaffLoginError(loginError instanceof Error ? loginError.message : "The shift could not be started. Please try again.");
    }
  };

  const clockOutStaff = useCallback(async (): Promise<boolean> => {
    if (!signedInStaff) return true;
    try {
      const openShift = await localDb.staff_shifts
        .where("staffId")
        .equals(signedInStaff.id)
        .filter((shift) => shift.endedAt === null)
        .first();
      if (openShift) {
        const endedAt = Date.now();
        const updated: StaffShift = { ...openShift, endedAt, updatedAt: endedAt, synced: 0 };
        await localDb.transaction("rw", [localDb.staff_shifts, localDb.outbox_queue], async () => {
          await localDb.staff_shifts.put(updated);
          await enqueueMutation("UPSERT_STAFF_SHIFT", updated);
        });
      }
      setSignedInStaff(null);
      setAdminUnlocked(false);
      setActiveView("pos");
      setStaffLoginName("");
      setStaffLoginPin("");
      if (activeStoreId) window.localStorage.removeItem(`kokan-pos-active-staff:${activeStoreId}`);
      showToast(`Shift ended for ${signedInStaff.name}.`);
      return true;
    } catch (clockOutError) {
      showToast(clockOutError instanceof Error ? clockOutError.message : "Could not record clock-out. Please retry.", "error");
      return false;
    }
  }, [activeStoreId, signedInStaff, showToast]);

  const switchDemoStaff = async (member: StaffMember) => {
    if (!demoMode) return;
    if (member.id === signedInStaff?.id) {
      setRoleSwitcherOpen(false);
      return;
    }
    if (signedInStaff) {
      const confirmed = window.confirm(`End ${signedInStaff.name}'s shift before switching to ${member.name}?`);
      if (!confirmed) return;
      if (!await clockOutStaff()) return;
    }
    setStaffLoginName(member.name);
    setStaffLoginPin("");
    setStaffLoginError("");
    setRoleSwitcherOpen(false);
  };

  useEffect(() => {
    if (!ready) return;
    let active = true;
    void localDb.active_cart
      .get(ACTIVE_CART_ID)
      .then((savedCart) => {
        if (active && savedCart) setCart(savedCart);
      })
      .catch(() => showToast("The saved cart could not be restored.", "error"));
    return () => {
      active = false;
    };
  }, [ready, showToast]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").then(async () => {
      if (!("caches" in window)) return;
      const scripts = Array.from(document.querySelectorAll<HTMLScriptElement>("script[src]")).map((element) => element.src);
      const stylesheets = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]')).map((element) => element.href);
      const assets = [...scripts, ...stylesheets].filter((asset) => {
        const url = new URL(asset);
        return url.origin === window.location.origin && url.pathname.startsWith("/_next/static/");
      });
      const cache = await caches.open("kokan-pos-shell-v7");
      await Promise.allSettled(assets.map(async (asset) => {
        const response = await fetch(asset, { cache: "force-cache" });
        if (response.ok) await cache.put(asset, response.clone());
      }));
    }).catch(() => undefined);
  }, []);

  const persistCart = useCallback((nextCart: ActiveCart) => {
    const stamped = { ...nextCart, updatedAt: Date.now() };
    setCart(stamped);
    void localDb.active_cart.put(stamped).catch(() => undefined);
  }, []);

  const addToCart = useCallback(
    (product: Product, quantity = 1) => {
      if (!Number.isFinite(quantity) || quantity <= 0) {
        showToast("Enter a quantity greater than zero.", "error");
        return;
      }
      if (product.stockQty <= 0) {
        showToast(`${product.name} is out of stock.`, "error");
        return;
      }
      const existing = cart.items.find((line) => line.productId === product.id);
      if ((existing?.quantity ?? 0) + quantity > product.stockQty) {
        showToast(`Only ${product.stockQty} ${product.unit} available.`, "info");
        return;
      }
      const items = existing
        ? cart.items.map((line) => (line.productId === product.id ? { ...line, quantity: line.quantity + quantity } : line))
        : [...cart.items, { productId: product.id, quantity }];
      persistCart({ ...cart, items });
      showToast(`${quantity} ${product.unit} ${product.name} added to ticket.`, "success");
    },
    [cart, persistCart, showToast],
  );

  const handleScannedValue = useCallback(
    (value: string) => {
      if (!continuousScan) setCameraOpen(false);
      setSearch(value);
      const match = products.find((product) => product.barcode?.trim() === value.trim());
      if (match) addToCart(match);
      else showToast(`No product found for barcode ${value}.`, "info");
    },
    [addToCart, continuousScan, products, showToast],
  );

  useEffect(() => {
    let buffer = "";
    let lastKeyAt = 0;
    const onKeyDown = (event: KeyboardEvent) => {
      const now = Date.now();
      if (event.key === "F1" || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k")) {
        event.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const target = event.target as HTMLElement | null;
        if (!target || !["INPUT", "TEXTAREA"].includes(target.tagName)) {
          event.preventDefault();
          searchInputRef.current?.focus();
          return;
        }
      }
      if (event.key === "F2" && invoices.length > 0) {
        event.preventDefault();
        setRecentReceiptsOpen(true);
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const target = event.target as HTMLElement | null;
        if (target && target !== searchInputRef.current && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
        const list = filteredProductsRef.current;
        if (list.length > 0) {
          event.preventDefault();
          setKeyboardProductIndex((index) => (index + (event.key === "ArrowDown" ? 1 : -1) + list.length) % list.length);
          setKeyboardSelectionActive(true);
          return;
        }
      }
      if (event.key === "Enter") {
        if (event.target === searchInputRef.current && products.some((product) => product.barcode?.trim() === searchInputRef.current?.value.trim())) {
          buffer = "";
          return;
        }
        if (event.target !== searchInputRef.current && buffer.length >= 4 && now - lastKeyAt < 120) {
          const barcode = buffer;
          const match = products.find((product) => product.barcode?.trim() === barcode.trim());
          if (match) addToCart(match);
        } else {
          const list = filteredProductsRef.current;
          if (list.length > 0) {
            event.preventDefault();
            const product = list[keyboardProductIndex % list.length];
            if (usesMeasuredQuantity(product)) {
              setQuantityModalProduct(product);
              setQuantityInput("");
            } else {
              addToCart(product);
            }
          }
        }
        buffer = "";
        return;
      }
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (now - lastKeyAt > 90) buffer = event.key;
        else buffer += event.key;
        lastKeyAt = now;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [addToCart, invoices.length, keyboardProductIndex, products]);

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(products.map((product) => product.category))).sort()],
    [products],
  );
  const orderedCategories = useMemo(() => {
    const savedOrder = new Map(categoryOrder.map((category, index) => [category, index]));
    return categories.slice(1).sort((first, second) =>
      (savedOrder.get(first) ?? Number.MAX_SAFE_INTEGER) - (savedOrder.get(second) ?? Number.MAX_SAFE_INTEGER)
      || first.localeCompare(second),
    );
  }, [categories, categoryOrder]);
  const moveCategory = (category: string, direction: -1 | 1) => {
    const currentIndex = orderedCategories.indexOf(category);
    const nextIndex = currentIndex + direction;
    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= orderedCategories.length) return;
    const next = [...orderedCategories];
    [next[currentIndex], next[nextIndex]] = [next[nextIndex], next[currentIndex]];
    try {
      const nextOrders = { ...categoryOrders, [activeStoreId ?? "local"]: next };
      window.localStorage.setItem("kokan-pos-category-order", JSON.stringify(nextOrders));
      setCategoryOrders(nextOrders);
    } catch {
      showToast("Category order could not be saved on this device.", "error");
    }
  };
  const favoriteProductIds = useMemo(
    () => new Set(favoriteProducts.map((favorite) => favorite.productId)),
    [favoriteProducts],
  );
  const recentProductIds = useMemo(() => {
    const recent = new Set<string>();
    for (const invoice of invoices.slice(0, 30)) {
      for (const item of invoice.items) recent.add(item.productId);
    }
    return recent;
  }, [invoices]);
  const categoryCounts = useMemo(
    () => products.reduce<Record<string, number>>((counts, product) => {
      counts[product.category] = (counts[product.category] ?? 0) + 1;
      return counts;
    }, {}),
    [products],
  );
  const pinnedProducts = useMemo(() => {
    const soldQuantity = new Map<string, number>();
    for (const invoice of invoices.slice(0, 100)) {
      for (const item of invoice.items) {
        soldQuantity.set(item.productId, (soldQuantity.get(item.productId) ?? 0) + item.quantity);
      }
    }
    const favorites = products.filter((product) => favoriteProductIds.has(product.id));
    const bestSellers = products
      .filter((product) => !favoriteProductIds.has(product.id) && (soldQuantity.get(product.id) ?? 0) > 0)
      .sort((first, second) => (soldQuantity.get(second.id) ?? 0) - (soldQuantity.get(first.id) ?? 0));
    return [...favorites, ...bestSellers].filter((product) => product.stockQty > 0).slice(0, 6);
  }, [favoriteProductIds, invoices, products]);
  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory = categoryFilter === "All" || categoryFilter === "Favorites" || categoryFilter === "Recent" || product.category === categoryFilter;
      const matchesFavorite = categoryFilter !== "Favorites" || favoriteProductIds.has(product.id);
      const matchesRecent = categoryFilter !== "Recent" || recentProductIds.has(product.id);
      const matchesSearch = matchesProductSearch(product, term);
      return matchesCategory && matchesFavorite && matchesRecent && matchesSearch;
    });
  }, [categoryFilter, favoriteProductIds, products, recentProductIds, search]);
  useEffect(() => {
    filteredProductsRef.current = filteredProducts;
  }, [filteredProducts]);

  const cartSubtotal = useMemo(
    () =>
      cart.items.reduce((sum, line) => {
        const product = products.find((item) => item.id === line.productId);
        return sum + (line.unitPriceOverride ?? product?.sellingPrice ?? 0) * line.quantity;
      }, 0),
    [cart.items, products],
  );
  const cartTotal = Math.max(0, cartSubtotal - cart.discount);
  const maximumDiscount = adminUnlocked ? cartSubtotal : cartSubtotal * 0.05;
  const quickCashAmounts = useMemo(() => {
    return Array.from(new Set([cartTotal, 50, 100, 200, 500]));
  }, [cartTotal]);
  const cartQuantity = cart.items.reduce((sum, line) => sum + line.quantity, 0);
  useEffect(() => {
    if (!("BroadcastChannel" in window)) return;
    const channel = new BroadcastChannel("kokan-pos-customer-display");
    channel.postMessage({
      shopName: shop?.shopName ?? "Kokan POS",
      upiId: shop?.upiId ?? "",
      items: cart.items.map((line) => {
        const product = products.find((item) => item.id === line.productId);
        return {
          name: line.customName ?? product?.name ?? "Custom item",
          quantity: line.quantity,
          unitPrice: line.unitPriceOverride ?? product?.sellingPrice ?? 0,
          lineTotal: (line.unitPriceOverride ?? product?.sellingPrice ?? 0) * line.quantity,
        };
      }),
      subtotal: cartSubtotal,
      discount: cart.discount,
      total: cartTotal,
      orderType,
      tokenNumber: cart.tokenNumber ?? null,
    });
    return () => channel.close();
  }, [cart, cartSubtotal, cartTotal, orderType, products, shop]);
  const parkedCartSummaries = useMemo(
    () => parkedCarts.map((parked) => ({
      ...parked,
      total: Math.max(0, parked.cart.items.reduce((sum, line) => {
        const product = products.find((item) => item.id === line.productId);
        return sum + (line.unitPriceOverride ?? product?.sellingPrice ?? 0) * line.quantity;
      }, 0) - parked.cart.discount),
      quantity: parked.cart.items.reduce((sum, line) => sum + line.quantity, 0),
    })),
    [parkedCarts, products],
  );
  const flagEnabled = (key: string) =>
    (flags.find((flag) => flag.key === key)?.enabled ??
      featureFallbacks.find((flag) => flag.key === key)?.enabled ??
      false) &&
    activeAccess?.features[key] !== false;
  const toggleFavoriteProduct = async (product: Product) => {
    try {
      const existing = await localDb.favorite_products.get(product.id);
      if (existing) {
        await localDb.favorite_products.delete(product.id);
        showToast(`${product.name} removed from favorites.`, "info");
      } else {
        await localDb.favorite_products.put({ id: product.id, productId: product.id, createdAt: Date.now() });
        showToast(`${product.name} added to favorites.`);
      }
    } catch (favoriteError) {
      showToast(favoriteError instanceof Error ? favoriteError.message : "Favorite could not be saved on this device.", "error");
    }
  };

  const changeQuantity = (productId: string, change: number) => {
    const line = cart.items.find((item) => item.productId === productId);
    if (!line) return;
    const product = products.find((item) => item.id === productId);
    const nextQuantity = line.quantity + change;
    if (product && nextQuantity > product.stockQty) {
      showToast(`Only ${product.stockQty} ${product.unit} available.`, "info");
      return;
    }
    const items = nextQuantity <= 0
      ? cart.items.filter((item) => item.productId !== productId)
      : cart.items.map((item) => (item.productId === productId ? { ...item, quantity: nextQuantity } : item));
    persistCart({ ...cart, items, discount: Math.min(cart.discount, cartSubtotal) });
  };

  const updateCartItemNote = (productId: string) => {
    const line = cart.items.find((item) => item.productId === productId);
    if (!line) return;
    const note = window.prompt("Add an item note or modifier:", line.note ?? "");
    if (note === null) return;
    const items = cart.items.map((item) => item.productId === productId ? { ...item, note: note.trim() || undefined } : item);
    persistCart({ ...cart, items });
  };

  const addCustomItem = () => {
    const name = customItemName.trim();
    const unitPrice = Number(customItemPrice);
    const quantity = Number(customItemQuantity);
    if (!name || !Number.isFinite(unitPrice) || unitPrice < 0 || !Number.isFinite(quantity) || quantity <= 0) {
      showToast("Enter an item name, a valid price, and a quantity greater than zero.", "error");
      return;
    }
    const productId = `custom-${createId()}`;
    persistCart({
      ...cart,
      items: [...cart.items, {
        productId,
        quantity,
        unitPriceOverride: unitPrice,
        customName: name,
        customUnit: customItemUnit.trim() || "item",
        customCategory: "Custom",
      }],
    });
    setCustomItemName("");
    setCustomItemPrice("");
    setCustomItemQuantity("1");
    setCustomItemUnit("item");
    setCustomItemOpen(false);
    showToast(`${name} added to ticket.`);
  };

  const openProductQuantity = (product: Product) => {
    if (usesMeasuredQuantity(product)) {
      setQuantityModalProduct(product);
      setQuantityInput("");
      return;
    }
    addToCart(product);
  };

  const addMeasuredQuantity = (quantity: number) => {
    if (!quantityModalProduct) return;
    addToCart(quantityModalProduct, quantity);
    setQuantityModalProduct(null);
    setQuantityInput("");
  };

  const setSelectedCustomer = (customerId: string) => {
    persistCart({ ...cart, customerId: customerId || null });
  };

  const repeatCustomerInvoice = (invoice: Invoice) => {
    if (cart.items.length > 0 && !window.confirm("Replace the current ticket with this previous customer basket?")) return;
    const restoredItems = invoice.items.flatMap((item) => {
      if (item.custom) {
        return [{
          productId: item.productId || `custom-${createId()}`,
          quantity: item.quantity,
          unitPriceOverride: item.unitPrice,
          customName: item.name,
          customUnit: item.unit,
          customCategory: item.category,
          note: item.note,
        }];
      }
      const currentProduct = products.find((product) => product.id === item.productId);
      if (!currentProduct || currentProduct.stockQty <= 0) return [];
      return [{ productId: item.productId, quantity: Math.min(item.quantity, currentProduct.stockQty) }];
    });
    if (restoredItems.length === 0) {
      showToast("None of the items from that purchase are currently available.", "error");
      return;
    }
    const restoredCart: ActiveCart = {
      id: ACTIVE_CART_ID,
      items: restoredItems,
      customerId: invoice.customerId,
      discount: 0,
      updatedAt: 0,
    };
    persistCart(restoredCart);
    setCustomerHistoryOpen(false);
    setMobileCartOpen(true);
    const skipped = invoice.items.length - restoredItems.length;
    showToast(skipped > 0 ? `Previous basket restored. ${skipped} unavailable item${skipped === 1 ? "" : "s"} skipped.` : "Previous customer basket restored.");
  };

  const requestView = (view: View) => {
    if (view === "pos" || adminUnlocked) {
      setActiveView(view);
      return;
    }
    setPendingAdminView(view);
    setPinInput("");
    setPinError("");
    setPinOpen(true);
  };

  const unlockAdmin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const pinHash = await hashPin(pinInput.trim());
    const hasAdminAccess = staff.some((member) =>
      member.active && (member.role === "owner" || member.role === "admin") && member.pinHash === pinHash,
    );
    if (hasAdminAccess) {
      setAdminUnlocked(true);
      setActiveView(pendingAdminView);
      setPinOpen(false);
      setPinInput("");
      setPinError("");
      if (quickCreatePending) {
        setEditingProduct(null);
        setProductModalOpen(true);
        setQuickCreatePending(false);
      }
      showToast("Owner tools unlocked.");
      return;
    }
    setPinError("That PIN didn’t match. Try again.");
  };

  const lockAdmin = () => {
    setAdminUnlocked(false);
    setActiveView("pos");
    showToast("Owner tools are locked.", "info");
  };

  const downloadReceiptPdf = async (invoice: Invoice) => {
    setInvoiceActionBusy(true);
    try {
      const { createInvoicePdfFile, downloadInvoicePdf } = await import("@/lib/invoice-pdf");
      downloadInvoicePdf(createInvoicePdfFile(invoice, shop));
      showToast("Receipt PDF downloaded.");
    } catch (pdfError) {
      showToast(pdfError instanceof Error ? pdfError.message : "The receipt PDF could not be generated.", "error");
    } finally {
      setInvoiceActionBusy(false);
    }
  };

  const shareReceiptPdf = async (invoice: Invoice) => {
    setInvoiceActionBusy(true);
    try {
      const { createInvoicePdfFile, downloadInvoicePdf } = await import("@/lib/invoice-pdf");
      const file = createInvoicePdfFile(invoice, shop);
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Receipt ${invoice.id.slice(0, 8).toUpperCase()}`,
          text: `Receipt from ${shop?.shopName ?? "Kokan POS Store"}`,
        });
      } else {
        downloadInvoicePdf(file);
        showToast("PDF downloaded. Attach it in WhatsApp or your messaging app.");
      }
    } catch (shareError) {
      if (shareError instanceof DOMException && shareError.name === "AbortError") return;
      showToast(shareError instanceof Error ? shareError.message : "The receipt could not be shared.", "error");
    } finally {
      setInvoiceActionBusy(false);
    }
  };

  const receiptWhatsAppUrl = (invoice: Invoice) => {
    if (!invoice.customerPhone) return null;
    let phone = invoice.customerPhone.replace(/\D/g, "");
    if (phone.startsWith("0")) phone = phone.slice(1);
    if (phone.length === 10) phone = `91${phone}`;
    if (phone.length < 10) return null;
    const message = `Hello${invoice.customerName ? ` ${invoice.customerName}` : ""}, your receipt from ${shop?.shopName ?? "Kokan POS"} is ready. Receipt #${invoice.id.slice(0, 8).toUpperCase()} · ${formatMoney(invoice.totalAmount)}. Please attach the downloaded receipt PDF to this chat.`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
  };

  const beginPayment = useCallback((mode: PaymentMode) => {
    if (cart.items.length === 0) {
      showToast("Add an item before checking out.", "info");
      return;
    }
    if (mode === "khata" && !cart.customerId) {
      showToast("Select a customer for a Khata sale.", "error");
      return;
    }
    setCashGiven(String(cartTotal));
    setMobileCartOpen(false);
    setPaymentMode(mode);
  }, [cart.customerId, cart.items.length, cartTotal, showToast]);

  useEffect(() => {
    const onCheckoutShortcut = (event: KeyboardEvent) => {
      if (event.key === "F9" || ((event.metaKey || event.ctrlKey) && event.key === "Enter")) {
        event.preventDefault();
        beginPayment("cash");
      }
    };
    window.addEventListener("keydown", onCheckoutShortcut);
    return () => window.removeEventListener("keydown", onCheckoutShortcut);
  }, [beginPayment]);

  const finishSale = async () => {
    if (!paymentMode || saleSaving) return;
    if (cart.discount > maximumDiscount) {
      showToast("This discount exceeds the cashier limit. Unlock manager access to approve it.", "error");
      return;
    }
    if (paymentMode === "khata" && !cart.customerId) {
      showToast("Select a customer for a Khata sale.", "error");
      return;
    }
    if (paymentMode === "cash" && (Number(cashGiven) || 0) < cartTotal) {
      showToast("Cash received must cover the sale total.", "error");
      return;
    }
    if (paymentMode === "upi" && !shop?.upiId.trim()) {
      showToast("Add your UPI ID in Settings before taking UPI payments.", "error");
      return;
    }
    if (paymentMode === "split") {
      const cashAmount = Number(splitCash) || 0;
      const upiAmount = Number(splitUpi) || 0;
      const khataAmount = Number(splitKhata) || 0;
      const tenderTotal = cashAmount + upiAmount + khataAmount;
      if (Math.abs(tenderTotal - cartTotal) > 0.01) {
        showToast("Split tenders must add up exactly to the sale total.", "error");
        return;
      }
      if (khataAmount > 0 && !cart.customerId) {
        showToast("Select a customer for the Khata portion.", "error");
        return;
      }
      if (upiAmount > 0 && !shop?.upiId.trim()) {
        showToast("Add your UPI ID in Settings before using a split UPI tender.", "error");
        return;
      }
    }

    setSaleSaving(true);
    const createdAt = Date.now();
    const customer = customers.find((item) => item.id === cart.customerId) ?? null;
    const invoiceItems: InvoiceItem[] = cart.items.flatMap((line) => {
      const product = products.find((item) => item.id === line.productId);
      if (line.customName) {
        const unitPrice = line.unitPriceOverride ?? 0;
        return [{
          productId: line.productId,
          name: line.customName,
          category: line.customCategory ?? "Custom",
          quantity: line.quantity,
          unit: line.customUnit ?? "item",
          unitPrice,
          unitCost: unitPrice,
          lineTotal: unitPrice * line.quantity,
          note: line.note,
          custom: true,
        }];
      }
      if (!product) return [];
      return [{
        productId: product.id,
        name: product.name,
        category: product.category,
        quantity: line.quantity,
        unit: product.unit,
        unitPrice: line.unitPriceOverride ?? product.sellingPrice,
        unitCost: product.costPrice,
        lineTotal: (line.unitPriceOverride ?? product.sellingPrice) * line.quantity,
        note: line.note,
      }];
    });
    if (invoiceItems.length !== cart.items.length) {
      setSaleSaving(false);
      showToast("A cart item is no longer available. Review the cart and try again.", "error");
      return;
    }
    const invoice: Invoice = {
      id: createId(),
      customerId: customer?.id ?? null,
      customerName: customer?.name ?? null,
      customerPhone: customer?.phone ?? null,
      items: invoiceItems,
      subtotal: cartSubtotal,
      discount: Math.min(cart.discount, cartSubtotal),
      totalAmount: cartTotal,
      paymentMode,
      paymentTenders: paymentMode === "split" ? ([
        Number(splitCash) > 0 ? { mode: "cash", amount: Number(splitCash) } : null,
        Number(splitUpi) > 0 ? { mode: "upi", amount: Number(splitUpi) } : null,
        Number(splitKhata) > 0 ? { mode: "khata", amount: Number(splitKhata) } : null,
      ].filter((tender): tender is PaymentTender => tender !== null)) : undefined,
      orderType,
      tokenNumber: orderType === "counter" ? null : cart.tokenNumber ?? null,
      kotStatus: orderType === "counter" ? undefined : "pending",
      createdAt,
      synced: 0,
    };
    const earnedPoints = Math.floor(cartTotal / 100);
    const clearedCart: ActiveCart = { id: ACTIVE_CART_ID, items: [], customerId: null, discount: 0, updatedAt: createdAt };

    try {
      await localDb.transaction(
        "rw",
        [localDb.products, localDb.customers, localDb.invoices, localDb.outbox_queue, localDb.active_cart],
        async () => {
          for (const line of cart.items) {
            if (line.customName) continue;
            const current = await localDb.products.get(line.productId);
            if (!current || current.stockQty < line.quantity) {
              throw new Error(`${current?.name ?? "An item"} no longer has enough stock.`);
            }
            const updatedProduct: Product = {
              ...current,
              stockQty: current.stockQty - line.quantity,
              updatedAt: createdAt,
              synced: 0,
            };
            await localDb.products.put(updatedProduct);
            await enqueueMutation("UPSERT_PRODUCT", updatedProduct);
          }

          if (customer && paymentMode !== "khata") {
            const currentCustomer = await localDb.customers.get(customer.id);
            if (currentCustomer) {
              const updatedCustomer: Customer = {
                ...currentCustomer,
                loyaltyPoints: (currentCustomer.loyaltyPoints ?? 0) + earnedPoints,
                updatedAt: createdAt,
                synced: 0,
              };
              await localDb.customers.put(updatedCustomer);
              await enqueueMutation("UPSERT_CUSTOMER", updatedCustomer);
            }
          }
          if (paymentMode === "khata" && customer) {
            const currentCustomer = await localDb.customers.get(customer.id);
            if (!currentCustomer) throw new Error("The selected customer is no longer available.");
            const updatedCustomer: Customer = {
              ...currentCustomer,
              currentBalance: currentCustomer.currentBalance + cartTotal,
              loyaltyPoints: (currentCustomer.loyaltyPoints ?? 0) + earnedPoints,
              updatedAt: createdAt,
              synced: 0,
            };
            await localDb.customers.put(updatedCustomer);
            await enqueueMutation("UPSERT_CUSTOMER", updatedCustomer);
          }
          if (paymentMode === "split" && customer) {
            const khataAmount = Number(splitKhata) || 0;
            if (khataAmount > 0) {
              const currentCustomer = await localDb.customers.get(customer.id);
              if (!currentCustomer) throw new Error("The selected customer is no longer available.");
              const updatedCustomer: Customer = {
                ...currentCustomer,
                currentBalance: currentCustomer.currentBalance + khataAmount,
                updatedAt: createdAt,
                synced: 0,
              };
              await localDb.customers.put(updatedCustomer);
              await enqueueMutation("UPSERT_CUSTOMER", updatedCustomer);
            }
          }

          await localDb.invoices.add(invoice);
          await enqueueMutation("UPSERT_INVOICE", invoice);
          await localDb.active_cart.put(clearedCart);
        },
      );
      setCart(clearedCart);
      setPaymentMode(null);
      setSplitCash("");
      setSplitUpi("");
      setSplitKhata("");
      setSuccessfulInvoice(invoice);
      showToast(`Sale complete · ${formatMoney(invoice.totalAmount)}`);
    } catch (saleError) {
      showToast(saleError instanceof Error ? saleError.message : "Sale could not be saved. Please try again.", "error");
    } finally {
      setSaleSaving(false);
    }
  };

  const saveProduct = async (draft: ProductDraft) => {
    const now = Date.now();
    const product: Product = {
      id: editingProduct?.id ?? createId(),
      name: draft.name.trim(),
      barcode: draft.barcode.trim() || null,
      category: draft.category,
      unit: draft.unit.trim() || "unit",
      sellingPrice: Math.max(0, Number(draft.sellingPrice) || 0),
      costPrice: Math.max(0, Number(draft.costPrice) || 0),
      stockQty: Math.max(0, Number(draft.stockQty) || 0),
      updatedAt: now,
      synced: 0,
    };
    try {
      await localDb.transaction("rw", [localDb.products, localDb.outbox_queue], async () => {
        await localDb.products.put(product);
        await enqueueMutation("UPSERT_PRODUCT", product);
      });
      setProductModalOpen(false);
      setEditingProduct(null);
      setProductInitialName("");
      showToast(editingProduct ? "Product updated on this device." : "Product added to your catalog.");
    } catch {
      showToast("Product could not be saved to local storage.", "error");
    }
  };

  const importProductsCsv = async (file: File) => {
    try {
      const rows = parseProductCsv(await file.text());
      const byBarcode = new Map<string, Product>();
      const importedById = new Map<string, Product>();
      const now = Date.now();
      for (const row of rows) {
        const existing = row.barcode
          ? byBarcode.get(row.barcode) ?? await localDb.products.where("barcode").equals(row.barcode).first()
          : undefined;
        const product: Product = {
          ...existing,
          id: existing?.id ?? createId(),
          ...row,
          updatedAt: now,
          synced: 0,
        };
        importedById.set(product.id, product);
        if (row.barcode) byBarcode.set(row.barcode, product);
      }
      const imported = Array.from(importedById.values());
      await localDb.transaction("rw", [localDb.products, localDb.outbox_queue], async () => {
        await localDb.products.bulkPut(imported);
        for (const product of imported) await enqueueMutation("UPSERT_PRODUCT", product);
      });
      showToast(`${imported.length} products imported. Matching barcodes were updated.`);
    } catch (importError) {
      showToast(importError instanceof Error ? importError.message : "The product CSV could not be imported.", "error");
    }
  };

  const updateProductSellingPrice = async (productId: string, sellingPrice: number): Promise<boolean> => {
    if (!Number.isFinite(sellingPrice) || sellingPrice <= 0) {
      showToast("Enter a valid selling price above zero.", "error");
      return false;
    }
    try {
      await localDb.transaction("rw", [localDb.products, localDb.outbox_queue], async () => {
        const product = await localDb.products.get(productId);
        if (!product) throw new Error("This product is no longer in the catalog.");
        const updatedProduct: Product = { ...product, sellingPrice, updatedAt: Date.now(), synced: 0 };
        await localDb.products.put(updatedProduct);
        await enqueueMutation("UPSERT_PRODUCT", updatedProduct);
      });
      showToast("Selling price updated on this device.");
      return true;
    } catch (priceError) {
      showToast(priceError instanceof Error ? `Price update failed: ${priceError.message}` : "Price update failed.", "error");
      return false;
    }
  };

  const removeProduct = async (product: Product) => {
    if (!window.confirm(`Remove “${product.name}” from your catalog?`)) return;
    const updatedAt = Date.now();
    try {
      await localDb.transaction("rw", [localDb.products, localDb.favorite_products, localDb.outbox_queue], async () => {
        await localDb.products.delete(product.id);
        await localDb.favorite_products.delete(product.id);
        await enqueueMutation("DELETE_PRODUCT", { id: product.id, updatedAt });
      });
      showToast(`${product.name} removed from inventory.`, "info");
    } catch {
      showToast("Product could not be removed.", "error");
    }
  };

  const saveCustomer = async (draft: CustomerDraft) => {
    const now = Date.now();
    const customer: Customer = {
      id: createId(),
      name: draft.name.trim(),
      phone: draft.phone.trim(),
      currentBalance: 0,
      updatedAt: now,
      synced: 0,
    };
    try {
      await localDb.transaction("rw", [localDb.customers, localDb.outbox_queue], async () => {
        await localDb.customers.add(customer);
        await enqueueMutation("UPSERT_CUSTOMER", customer);
      });
      if (activeView === "pos") setSelectedCustomer(customer.id);
      setCustomerModalOpen(false);
      showToast(`${customer.name} added to your customers.`);
    } catch {
      showToast("Customer could not be saved locally.", "error");
    }
  };

  const saveOperation = async (payload: OperationsPayload) => {
    const now = Date.now();
    const operation: OperationsRecord = { id: createId(), payload, createdAt: now, updatedAt: now, synced: 0 };
    await localDb.transaction("rw", [localDb.operations, localDb.outbox_queue], async () => {
      await localDb.operations.add(operation);
      await enqueueMutation("UPSERT_OPERATION", operation);
    });
    return operation;
  };

  const saveStockAdjustment = async (productId: string, newQuantity: number, reason: string): Promise<boolean> => {
    if (!Number.isFinite(newQuantity) || newQuantity < 0 || !reason.trim()) {
      showToast("Choose a product and enter a valid counted quantity and reason.", "error");
      return false;
    }
    const now = Date.now();
    let productName = "";
    let unchanged = false;
    try {
      await localDb.transaction("rw", [localDb.products, localDb.operations, localDb.outbox_queue], async () => {
        const product = await localDb.products.get(productId);
        if (!product) throw new Error("This product is no longer in the catalog.");
        productName = product.name;
        if (product.stockQty === newQuantity) {
          unchanged = true;
          return;
        }
        const updatedProduct: Product = { ...product, stockQty: newQuantity, updatedAt: now, synced: 0 };
        const operation: OperationsRecord = {
          id: createId(),
          payload: {
            kind: "stock_adjustment",
            productId,
            productName: product.name,
            previousQty: product.stockQty,
            quantityDelta: newQuantity - product.stockQty,
            reason,
          },
          createdAt: now,
          updatedAt: now,
          synced: 0,
        };
        await localDb.products.put(updatedProduct);
        await localDb.operations.add(operation);
        await enqueueMutation("UPSERT_PRODUCT", updatedProduct);
        await enqueueMutation("UPSERT_OPERATION", operation);
      });
      showToast(unchanged ? "The counted stock matches the current quantity." : `Stock count saved for ${productName}.`, unchanged ? "info" : "success");
      return true;
    } catch (saveError) {
      showToast(saveError instanceof Error ? saveError.message : "Stock adjustment could not be saved.", "error");
      return false;
    }
  };

  const receivePurchase = async (productId: string, supplier: string, quantity: number, unitCost: number, note: string): Promise<boolean> => {
    if (!supplier.trim() || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitCost) || unitCost < 0) {
      showToast("Enter a supplier, product, positive quantity, and valid unit cost.", "error");
      return false;
    }
    const now = Date.now();
    let productUnit = "unit";
    try {
      await localDb.transaction("rw", [localDb.products, localDb.operations, localDb.outbox_queue], async () => {
        const product = await localDb.products.get(productId);
        if (!product) throw new Error("This product is no longer in the catalog.");
        productUnit = product.unit;
        const updatedProduct: Product = { ...product, stockQty: product.stockQty + quantity, costPrice: unitCost, updatedAt: now, synced: 0 };
        const operation: OperationsRecord = {
          id: createId(),
          payload: {
            kind: "purchase",
            supplier: supplier.trim(),
            productId,
            productName: product.name,
            quantity,
            unitCost,
            total: quantity * unitCost,
            note,
          },
          createdAt: now,
          updatedAt: now,
          synced: 0,
        };
        await localDb.products.put(updatedProduct);
        await localDb.operations.add(operation);
        await enqueueMutation("UPSERT_PRODUCT", updatedProduct);
        await enqueueMutation("UPSERT_OPERATION", operation);
      });
      showToast(`${quantity} ${productUnit}${quantity === 1 ? "" : "s"} received from ${supplier}.`);
      return true;
    } catch (saveError) {
      showToast(saveError instanceof Error ? saveError.message : "The supplier purchase could not be saved.", "error");
      return false;
    }
  };

  const recordExpense = async (category: string, amount: number, description: string, paymentMode: "cash" | "upi"): Promise<boolean> => {
    if (!category.trim() || !Number.isFinite(amount) || amount <= 0 || !description.trim()) {
      showToast("Enter a category, positive amount, and description.", "error");
      return false;
    }
    try {
      await saveOperation({ kind: "expense", category, amount, description, paymentMode });
      showToast(`${category} expense recorded.`);
      return true;
    } catch (saveError) {
      showToast(saveError instanceof Error ? saveError.message : "Expense could not be saved.", "error");
      return false;
    }
  };

  const recordReturn = async (invoiceId: string, productId: string, quantity: number): Promise<boolean> => {
    if (!Number.isInteger(quantity) || quantity < 1) {
      showToast("This return is no longer valid. Refresh the selected sale and try again.", "error");
      return false;
    }
    const now = Date.now();
    let returnedItemName = "";
    let refundAmount = 0;
    let refundPaymentMode: PaymentMode = "cash";
    try {
      await localDb.transaction("rw", [localDb.invoices, localDb.products, localDb.customers, localDb.operations, localDb.outbox_queue], async () => {
        const invoice = await localDb.invoices.get(invoiceId);
        const item = invoice?.items.find((line) => line.productId === productId);
        const product = await localDb.products.get(productId);
        const operationRows = await localDb.operations.toArray();
        const alreadyReturned = operationRows.reduce((sum, operation) =>
          operation.payload.kind === "return" && operation.payload.invoiceId === invoiceId && operation.payload.productId === productId
            ? sum + operation.payload.quantity
            : sum, 0);
        if (!invoice || !item || !product || alreadyReturned + quantity > item.quantity) {
          throw new Error("This return exceeds the remaining quantity on the original sale.");
        }
        returnedItemName = item.name;
        refundPaymentMode = invoice.paymentMode;
        refundAmount = invoice.subtotal > 0
          ? item.lineTotal * (quantity / item.quantity) * (invoice.totalAmount / invoice.subtotal)
          : 0;
        const profitReversal = invoice.subtotal > 0
          ? ((item.unitPrice - item.unitCost) * quantity - invoice.discount * (item.lineTotal / invoice.subtotal) * (quantity / item.quantity))
          : 0;
        const updatedProduct: Product = { ...product, stockQty: product.stockQty + quantity, updatedAt: now, synced: 0 };
        const operation: OperationsRecord = {
          id: createId(),
          payload: {
            kind: "return",
            invoiceId,
            invoiceNumber: invoice.id.slice(0, 8).toUpperCase(),
            paymentMode: invoice.paymentMode,
            productId,
            productName: item.name,
            quantity,
            amount: refundAmount,
            profitReversal,
          },
          createdAt: now,
          updatedAt: now,
          synced: 0,
        };
        const customer = invoice.paymentMode === "khata" && invoice.customerId
          ? await localDb.customers.get(invoice.customerId)
          : undefined;
        if (invoice.paymentMode === "khata" && invoice.customerId && !customer) {
          throw new Error("The Khata customer for this sale is no longer available.");
        }
        const updatedCustomer = customer
          ? { ...customer, currentBalance: Math.max(0, customer.currentBalance - refundAmount), updatedAt: now, synced: 0 as const }
          : null;
        await localDb.products.put(updatedProduct);
        if (updatedCustomer) {
          await localDb.customers.put(updatedCustomer);
          await enqueueMutation("UPSERT_CUSTOMER", updatedCustomer);
        }
        await localDb.operations.add(operation);
        await enqueueMutation("UPSERT_PRODUCT", updatedProduct);
        await enqueueMutation("UPSERT_OPERATION", operation);
      });
      showToast(`Return recorded for ${returnedItemName}. Refund ${formatMoney(refundAmount)} via ${getPaymentLabel(refundPaymentMode)}.`);
      return true;
    } catch (saveError) {
      showToast(saveError instanceof Error ? saveError.message : "The return could not be saved.", "error");
      return false;
    }
  };

  const recordCustomerPayment = async (customerId: string, amount: number, note: string): Promise<boolean> => {
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast("Payment must be positive and no greater than the current balance.", "error");
      return false;
    }
    const now = Date.now();
    let customerName = "";
    try {
      await localDb.transaction("rw", [localDb.customers, localDb.operations, localDb.outbox_queue], async () => {
        const customer = await localDb.customers.get(customerId);
        if (!customer || amount > customer.currentBalance) {
          throw new Error("Payment must be no greater than the customer's current balance.");
        }
        customerName = customer.name;
        const updatedCustomer: Customer = { ...customer, currentBalance: customer.currentBalance - amount, updatedAt: now, synced: 0 };
        const operation: OperationsRecord = {
          id: createId(),
          payload: { kind: "customer_payment", customerId, customerName: customer.name, amount, note },
          createdAt: now,
          updatedAt: now,
          synced: 0,
        };
        await localDb.customers.put(updatedCustomer);
        await localDb.operations.add(operation);
        await enqueueMutation("UPSERT_CUSTOMER", updatedCustomer);
        await enqueueMutation("UPSERT_OPERATION", operation);
      });
      showToast(`${formatMoney(amount)} collected from ${customerName}.`);
      return true;
    } catch (saveError) {
      showToast(saveError instanceof Error ? saveError.message : "Customer payment could not be saved.", "error");
      return false;
    }
  };

  const recordCashClose = async (openingFloat: number, countedCash: number, expectedCash: number): Promise<boolean> => {
    if (![openingFloat, countedCash, expectedCash].every((value) => Number.isFinite(value) && value >= 0)) {
      showToast("Enter valid non-negative cash amounts.", "error");
      return false;
    }
    const now = Date.now();
    try {
      await saveOperation({
        kind: "cash_close",
        dateKey: new Date(now).toLocaleDateString("en-CA"),
        openingFloat,
        countedCash,
        expectedCash,
        variance: countedCash - expectedCash,
      });
      showToast(`Cash close saved. Variance: ${formatMoney(countedCash - expectedCash)}.`);
      return true;
    } catch (saveError) {
      showToast(saveError instanceof Error ? saveError.message : "Cash close could not be saved.", "error");
      return false;
    }
  };

  const saveStaffMember = async (draft: StaffDraft) => {
    const name = draft.name.trim();
    const hourlyRate = Number(draft.hourlyRate);
    if (!name || draft.pin.length < 4 || draft.pin.length > 8 || !/^\d+$/.test(draft.pin)) {
      showToast("Enter a name and a PIN with 4 to 8 digits.", "error");
      return;
    }
    if (staff.some((member) => member.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      showToast("A team member with that name already exists. Choose a unique name for sign-in.", "error");
      return;
    }
    if (!Number.isFinite(hourlyRate) || hourlyRate < 0) {
      showToast("Enter a valid hourly rate of zero or more.", "error");
      return;
    }
    const now = Date.now();
    const member: StaffMember = {
      id: createId(),
      name,
      role: draft.role as StaffRole,
      active: true,
      pinHash: await hashPin(draft.pin),
      hourlyRate,
      updatedAt: now,
      synced: 0,
    };
    try {
      await localDb.transaction("rw", [localDb.staff, localDb.outbox_queue], async () => {
        await localDb.staff.add(member);
        await enqueueMutation("UPSERT_STAFF", member);
      });
      setStaffModalOpen(false);
      showToast(`${member.name} added to the team.`);
    } catch {
      showToast("Team member could not be saved locally.", "error");
    }
  };

  const updateStaffRate = async (member: StaffMember, hourlyRate: number) => {
    if (!Number.isFinite(hourlyRate) || hourlyRate < 0) {
      showToast("Hourly rate must be zero or more.", "error");
      return;
    }
    const updated: StaffMember = { ...member, hourlyRate, updatedAt: Date.now(), synced: 0 };
    try {
      await localDb.transaction("rw", [localDb.staff, localDb.outbox_queue], async () => {
        await localDb.staff.put(updated);
        await enqueueMutation("UPSERT_STAFF", updated);
      });
      showToast(`Hourly rate updated for ${member.name}.`);
    } catch (saveError) {
      showToast(saveError instanceof Error ? saveError.message : "Hourly rate could not be saved.", "error");
    }
  };

  const setStaffActive = async (member: StaffMember) => {
    if (member.role === "owner") {
      showToast("The shop owner account cannot be deactivated here.", "error");
      return;
    }
    if (member.active && signedInStaff?.id === member.id) {
      showToast("Clock out before deactivating your own account.", "info");
      return;
    }
    const active = !member.active;
    const updated: StaffMember = { ...member, active, updatedAt: Date.now(), synced: 0 };
    try {
      await localDb.transaction("rw", [localDb.staff, localDb.outbox_queue], async () => {
        await localDb.staff.put(updated);
        await enqueueMutation("UPSERT_STAFF", updated);
      });
      showToast(`${member.name} ${active ? "reactivated" : "deactivated"}.`);
    } catch (saveError) {
      showToast(saveError instanceof Error ? saveError.message : "Team access could not be updated.", "error");
    }
  };

  const closeStaffShift = async (shift: StaffShift) => {
    if (shift.endedAt) return;
    if (!window.confirm(`Record clock-out now for ${shift.staffName}?`)) return;
    const endedAt = Date.now();
    const updated: StaffShift = { ...shift, endedAt, updatedAt: endedAt, synced: 0 };
    try {
      await localDb.transaction("rw", [localDb.staff_shifts, localDb.outbox_queue], async () => {
        await localDb.staff_shifts.put(updated);
        await enqueueMutation("UPSERT_STAFF_SHIFT", updated);
      });
      showToast(`Clock-out recorded for ${shift.staffName}.`);
    } catch (saveError) {
      showToast(saveError instanceof Error ? saveError.message : "The shift could not be closed.", "error");
    }
  };

  const saveOwnerPin = async (draft: OwnerPinDraft) => {
    if (draft.newPin.length < 4 || draft.newPin.length > 8) {
      showToast("Choose a PIN with 4 to 8 digits.", "error");
      return;
    }
    if (draft.newPin !== draft.confirmation) {
      showToast("The new PIN and confirmation don’t match.", "error");
      return;
    }
    const owner = staff.find((member) => member.active && member.role === "owner");
    if (!owner || owner.pinHash !== await hashPin(draft.currentPin)) {
      showToast("The current owner PIN didn’t match.", "error");
      return;
    }
    const updatedOwner: StaffMember = { ...owner, pinHash: await hashPin(draft.newPin), updatedAt: Date.now(), synced: 0 };
    try {
      await localDb.transaction("rw", [localDb.staff, localDb.outbox_queue], async () => {
        await localDb.staff.put(updatedOwner);
        await enqueueMutation("UPSERT_STAFF", updatedOwner);
      });
      setPinChangeOpen(false);
      showToast("Owner PIN changed on this device.");
    } catch {
      showToast("Owner PIN could not be saved locally.", "error");
    }
  };

  const saveShopProfile = async (draft: Omit<ShopProfile, "id" | "updatedAt">) => {
    const profile: ShopProfile = {
      id: CURRENT_SHOP_ID,
      ...draft,
      updatedAt: Date.now(),
    };
    try {
      await localDb.transaction("rw", [localDb.shop_profile, localDb.staff, localDb.outbox_queue], async () => {
        await localDb.shop_profile.put(profile);
        await enqueueMutation("UPSERT_SHOP_PROFILE", profile);
        const owner = await localDb.staff.where("role").equals("owner").filter((member) => member.active).first();
        if (owner && owner.name !== profile.ownerName) {
          const updatedOwner: StaffMember = { ...owner, name: profile.ownerName, updatedAt: profile.updatedAt, synced: 0 };
          await localDb.staff.put(updatedOwner);
          await enqueueMutation("UPSERT_STAFF", updatedOwner);
        }
      });
      setSignedInStaff((current) => current?.role === "owner" ? { ...current, name: profile.ownerName } : current);
      showToast("Shop details saved on this device.");
    } catch {
      showToast("Shop details could not be saved.", "error");
    }
  };

  const toggleFeature = async (flag: FeatureFlag) => {
    if (activeAccess?.features[flag.key] === false) {
      showToast(`${flag.label} is disabled by the Kokan POS developer team.`, "info");
      return;
    }
    const updated: FeatureFlag = { ...flag, enabled: !flag.enabled, updatedAt: Date.now(), synced: 0 };
    try {
      await localDb.transaction("rw", [localDb.feature_flags, localDb.outbox_queue], async () => {
        await localDb.feature_flags.put(updated);
        await enqueueMutation("UPSERT_FEATURE_FLAG", updated);
      });
      showToast(`${flag.label} ${updated.enabled ? "enabled" : "turned off"}.`, "info");
    } catch {
      showToast("That feature could not be updated.", "error");
    }
  };

  const printThermalReceipt = async (invoice?: Invoice) => {
    if (!flagEnabled("enable_thermal_print")) {
      showToast("Thermal printing is turned off in Features.", "info");
      return;
    }
    setPrinterBusy(true);
    try {
      const bluetooth = (navigator as Navigator & { bluetooth?: BluetoothApiLike }).bluetooth;
      if (!bluetooth) throw new Error("Web Bluetooth is not supported in this browser. Try Chrome on Android or desktop.");
      const device = await bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ["000018f0-0000-1000-8000-00805f9b34fb"],
      });
      if (!device.gatt) throw new Error("This printer did not provide a Bluetooth GATT connection.");
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService("000018f0-0000-1000-8000-00805f9b34fb");
      const characteristic = await service.getCharacteristic("00002af1-0000-1000-8000-00805f9b34fb");
      const lines = invoice
        ? [
            shop?.shopName ?? "Kokan Corner",
            shop?.area ?? "",
            "--------------------------------",
            `Receipt ${invoice.id.slice(0, 8).toUpperCase()}`,
            formatDateTime(invoice.createdAt),
            "--------------------------------",
            ...invoice.items.map((item) => `${item.name.slice(0, 18)} x${item.quantity}  ${formatMoney(item.lineTotal)}`),
            "--------------------------------",
            `TOTAL  ${formatMoney(invoice.totalAmount)}`,
            `PAID BY  ${getPaymentLabel(invoice.paymentMode)}`,
            "Thank you!",
          ]
        : [shop?.shopName ?? "Kokan Corner", "Printer test", "Kokan POS is ready.", "Thank you!"];
      const text = `\x1B@\x1Ba\x01${lines.join("\n")}\n\n\n\x1DVA\x00`;
      const bytes = new TextEncoder().encode(text);
      for (let offset = 0; offset < bytes.length; offset += 128) {
        const chunk = bytes.slice(offset, offset + 128).buffer as ArrayBuffer;
        if (characteristic.writeValueWithoutResponse) await characteristic.writeValueWithoutResponse(chunk);
        else if (characteristic.writeValue) await characteristic.writeValue(chunk);
        else throw new Error("The selected printer does not allow writing receipt data.");
      }
      showToast("Receipt sent to your Bluetooth printer.");
    } catch (printError) {
      const message = printError instanceof Error ? printError.message : "Printer connection failed. Check Bluetooth and try again.";
      showToast(message, "error");
    } finally {
      setPrinterBusy(false);
    }
  };

  if (!authReady) {
    return (
      <main className="loading-screen">
        <div className="loading-brand"><KokanMark className="brand-mark" /><span>kokan<span className="brand-light">pos</span></span></div>
        <div className="loading-spinner" />
        <p>Checking your account…</p>
        <small>Your store data stays private to your account.</small>
      </main>
    );
  }

  if ((!session && !demoMode) || !activeAccess) {
    return (
      <AccessPortal
        supabase={supabase}
        session={session}
        account={account}
        accountLoading={accountLoading}
        accountError={accountError}
        onTryDemo={enterDemoMode}
        onRefresh={() => void refreshAccount()}
        onSignOut={() => void supabase?.auth.signOut()}
      />
    );
  }

  if (!ready) {
    return (
      <main className="loading-screen">
        <div className="loading-brand"><KokanMark className="brand-mark" /><span>kokan<span className="brand-light">pos</span></span></div>
        <div className="loading-spinner" />
        <p>Opening your local shop…</p>
        <small>Your catalog stays on this device.</small>
      </main>
    );
  }

  if (error) {
    return (
      <main className="loading-screen storage-error">
        <div className="error-mark"><CircleAlert size={26} /></div>
        <h1>Local storage needs attention</h1>
        <p>{error}</p>
        <button className="button button-primary" onClick={() => window.location.reload()}>Reload Kokan POS</button>
      </main>
    );
  }

  if (!signedInStaff) {
    return (
      <StaffSignInScreen
        demoMode={demoMode}
        shopName={shop?.shopName ?? "Your shop"}
        staff={staff}
        name={staffLoginName}
        pin={staffLoginPin}
        error={staffLoginError}
        lockedUntil={staffLoginLockedUntil}
        onNameChange={(value) => { setStaffLoginName(value); setStaffLoginError(""); }}
        onPinChange={(value) => { setStaffLoginPin(value.replace(/\D/g, "").slice(0, 8)); setStaffLoginError(""); }}
        onSubmit={signInStaff}
        onOwnerSignOut={() => demoMode ? exitDemoMode() : void supabase?.auth.signOut()}
      />
    );
  }

  const title = pageTitles[activeView];
  const selectedCustomer = customers.find((customer) => customer.id === cart.customerId) ?? null;
  const selectedCustomerInvoices = selectedCustomer
    ? invoices.filter((invoice) => invoice.customerId === selectedCustomer.id).slice(0, 3)
    : [];
  const signedInShift = shifts.find((shift) => shift.staffId === signedInStaff.id && shift.endedAt === null);
  const signedInShiftInvoices = signedInShift
    ? invoices.filter((invoice) => invoice.createdAt >= signedInShift.startedAt)
    : [];
  const signedInShiftSales = signedInShiftInvoices.reduce((sum, invoice) => sum + invoice.totalAmount, 0);
  const filteredCustomerOptions = customers.filter((customer) =>
    `${customer.name} ${customer.phone}`.toLocaleLowerCase().includes(customerLookup.trim().toLocaleLowerCase()),
  ).slice(0, 8);
  const syncLabel = demoMode
    ? sync.isOnline ? "Demo · local only" : "Offline demo · local only"
    : !sync.isOnline
      ? "Working offline"
      : sync.syncing
        ? "Syncing changes"
        : sync.lastError
          ? "Sync needs attention"
          : sync.pendingCount
            ? `${sync.pendingCount} to sync`
            : "All changes saved";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <KokanMark className="brand-mark" />
          <span className="brand-name">kokan<span>pos</span></span>
        </div>
        <div className="shop-switcher">
          <div className="shop-avatar"><Store size={17} /></div>
          <div className="shop-switcher-copy"><strong>{shop?.shopName ?? "Kokan Corner"}</strong><span>{shop?.area ?? "Your local shop"}</span></div>
          <ChevronDown size={15} className="shop-chevron" />
        </div>

        <p className="nav-section-label">WORKSPACE</p>
        <nav className="main-nav" aria-label="Main navigation">
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button
                className={`nav-link ${activeView === item.key ? "nav-link-active" : ""}`}
                key={item.key}
                onClick={() => requestView(item.key)}
                aria-current={activeView === item.key ? "page" : undefined}
                title={item.label}
              >
                <Icon size={19} strokeWidth={1.8} />
                <span className="nav-label">{item.label}</span>
                {item.badge && <span className="nav-shortcut">{item.badge}</span>}
                {item.key !== "pos" && !adminUnlocked && <LockKeyhole size={13} className="nav-lock" />}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-spacer" />
        <div className={`sidebar-sync ${!sync.isOnline ? "sidebar-sync-offline" : ""}`}>
          <div className="sync-icon-wrap">{sync.isOnline ? <Wifi size={17} /> : <WifiOff size={17} />}</div>
          <div className="sidebar-sync-copy">
            <strong>{syncLabel}</strong>
            <span>{sync.isOnline ? "Your till is ready" : "Sales saved on this device"}</span>
          </div>
          <span className={`sync-dot ${sync.isOnline && sync.pendingCount === 0 ? "sync-dot-green" : ""}`} />
        </div>
        <div className="sidebar-profile">
          <div className="profile-avatar">{initials(shop?.ownerName ?? "Asha Sawant")}</div>
          <button type="button" className="sidebar-profile-copy profile-switch-trigger" onClick={() => demoMode ? setRoleSwitcherOpen(true) : showToast("End this shift to switch staff.", "info")} title={demoMode ? "Switch demo staff" : "Staff sign-in"}>
            <strong>{signedInStaff.name}</strong><span>{signedInStaff.role === "owner" ? "Shop owner" : signedInStaff.role === "admin" ? "Administrator" : "Cashier"}{demoMode ? " · Switch" : ""}</span>
          </button>
          {adminUnlocked ? (
            <button className="profile-action" onClick={lockAdmin} aria-label="Lock owner tools" title="Lock owner tools"><LogOut size={16} /></button>
          ) : (
            <button className="profile-action" onClick={() => requestView("settings")} aria-label="Open owner tools" title="Open owner tools"><KeyRound size={16} /></button>
          )}
        </div>
        <div className="sidebar-version">KOKAN POS <span>·</span> LOCAL FIRST</div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="mobile-brand-lockup"><KokanMark className="brand-mark" /><span>kokan<span>pos</span></span></div>
          <div className="topbar-title">
            <span className="eyebrow">{title.eyebrow}</span>
            <h1>{title.title}</h1>
            <p>{title.subtitle}</p>
          </div>
          <div className="topbar-actions">
            {demoMode && <div className="demo-mode-badge"><span>DEMO · LOCAL ONLY</span><button type="button" onClick={() => setDemoResetConfirmOpen(true)}>Reset</button><button type="button" onClick={exitDemoMode}>Exit</button></div>}
            <div className={`top-sync-pill ${!sync.isOnline || sync.lastError ? "top-sync-offline" : ""}`} title={sync.lastError ?? syncLabel}>
              {sync.isOnline ? <span className="online-indicator" /> : <WifiOff size={14} />}
              <span>{syncLabel}</span>
            </div>
            <button className="top-icon-button" aria-label="Notifications" onClick={() => showToast("You’re all caught up.", "info")}><Bell size={18} /><span className="notification-dot" /></button>
            {activeView === "pos" && <button type="button" className="top-icon-button" aria-label="Open customer display" title="Open dual-screen customer display" onClick={() => window.open("/customer-display", "_blank", "popup,width=1100,height=720")}><Monitor size={18} /></button>}
            {signedInShift && <span className="cashier-shift-sales" title={`Your shift: ${signedInShiftInvoices.length} tickets since ${formatDateTime(signedInShift.startedAt)}`}><span>MY SHIFT</span><strong>{formatMoney(signedInShiftSales)}</strong></span>}
            <button type="button" className="button button-secondary shift-end-button" onClick={() => void clockOutStaff()} title="Record clock-out and switch staff"><Clock3 size={15} /> End shift</button>
            {activeView === "pos" && invoices.length > 0 && <button type="button" className="button button-secondary recent-receipts-button" onClick={() => setRecentReceiptsOpen(true)} title="Find and reprint a recent receipt (F2)"><History size={15} /><span>Receipts</span><kbd>F2</kbd></button>}
            <div className="top-avatar" title={signedInStaff.name}>{initials(signedInStaff.name)}</div>
          </div>
        </header>

        <div className="page-content">
          {activeView === "admin" && (
            <AdminDashboard
              demoMode={demoMode}
              storeId={activeStoreId ?? ""}
              shop={shop}
              products={products}
              customers={customers}
              invoices={invoices}
              staff={staff}
              isOnline={sync.isOnline}
              syncLabel={syncLabel}
              pendingCount={sync.pendingCount}
              onNavigate={requestView}
              onAddProduct={() => { setEditingProduct(null); setProductModalOpen(true); }}
              onAddCustomer={() => setCustomerModalOpen(true)}
              onAddStaff={() => setStaffModalOpen(true)}
            />
          )}

          {activeView === "pos" && (
            <section className={`pos-layout${mobileCartOpen ? " mobile-cart-open" : ""}`}>
              <div className="catalog-panel">
                <div className="catalog-toolbar">
                  <div className="section-title-row">
                    <div><h2>Browse products</h2><p>{products.length} items in your catalog</p></div>
                    <span className="catalog-live"><span /> LOCAL CATALOG</span>
                  </div>
                  <div className="catalog-search-row">
                    <label className="search-field">
                      <Search size={18} />
                      <input ref={searchInputRef} value={search} onChange={(event) => { setSearch(event.target.value); setKeyboardSelectionActive(false); }} onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          const match = products.find((product) => product.barcode === search.trim());
                          if (match) addToCart(match);
                        }
                      }} placeholder="Search or scan products…" aria-label="Search products" />
                      <kbd>⌘ K</kbd>
                    </label>
                    {flagEnabled("enable_camera_scan") && <button className="scan-button" onClick={() => setCameraOpen(true)}><ScanLine size={17} /><span>Scan</span></button>}
                  </div>
                  <div className="catalog-quick-actions">
                    <button className="button button-secondary custom-item-trigger" onClick={() => setCustomItemOpen(true)}><Plus size={14} /> Custom item</button>
                    <button
                      className="button button-secondary density-toggle"
                      onClick={() => {
                        const density = gridDensity === "compact" ? "comfortable" : "compact";
                        setGridDensity(density);
                        try {
                          window.localStorage.setItem("kokan-pos-grid-density", density);
                        } catch (storageError) {
                          showToast(storageError instanceof Error ? `Grid preference could not be saved: ${storageError.message}` : "Grid preference could not be saved.", "error");
                        }
                      }}
                      aria-pressed={gridDensity === "compact"}
                      title="Switch between comfortable and compact product tiles"
                    >{gridDensity === "compact" ? "Comfortable grid" : "Compact grid"}</button>
                  </div>
                  {pinnedProducts.length > 0 && (
                    <div className="pinned-products" aria-label="Favorites and top sellers">
                      <span className="pinned-products-label"><Star size={12} /> Favorites & top sellers</span>
                      <div className="pinned-products-list">{pinnedProducts.map((product) => (
                        <button key={product.id} className="pinned-product" onClick={() => openProductQuantity(product)} title={`${product.name} · ${formatMoney(product.sellingPrice)} / ${product.unit}`}>
                          <span>{productEmoji(product)}</span><strong>{product.name}</strong><small>{formatMoney(product.sellingPrice)}</small>
                        </button>
                      ))}</div>
                    </div>
                  )}
                  <div className="category-filters" aria-label="Filter product categories">
                    <button className={`category-chip ${categoryFilter === "Favorites" ? "category-chip-active" : ""}`} onClick={() => setCategoryFilter("Favorites")} title="Favorite products are saved on this device"><Star size={13} />Favorites <span className="category-count">{favoriteProducts.length}</span></button>
                    <button className={`category-chip ${categoryFilter === "Recent" ? "category-chip-active" : ""}`} onClick={() => setCategoryFilter("Recent")} title="Products sold on your last 30 tickets"><Clock3 size={13} />Recent <span className="category-count">{recentProductIds.size}</span></button>
                    <button className={`category-chip ${categoryFilter === "All" ? "category-chip-active" : ""}`} onClick={() => setCategoryFilter("All")}>All <span className="category-count">{products.length}</span></button>
                    {orderedCategories.map((category, index) => (
                      <div className="category-chip-group" key={category}>
                      <button key={category} className={`category-chip ${categoryFilter === category ? "category-chip-active" : ""}`} onClick={() => setCategoryFilter(category)}>
                        <span>{categoryStyle(category).emoji}</span>{category} <span className="category-count">{categoryCounts[category] ?? 0}</span>
                      </button>
                      {categoryReorderMode && signedInStaff.role === "owner" && <span className="category-reorder-controls"><button type="button" aria-label={`Move ${category} earlier`} title="Move earlier" disabled={index === 0} onClick={() => moveCategory(category, -1)}>↑</button><button type="button" aria-label={`Move ${category} later`} title="Move later" disabled={index === orderedCategories.length - 1} onClick={() => moveCategory(category, 1)}>↓</button></span>}
                      </div>
                    ))}
                    {signedInStaff.role === "owner" && <button className="category-chip category-reorder-toggle" type="button" aria-pressed={categoryReorderMode} onClick={() => setCategoryReorderMode((current) => !current)}>{categoryReorderMode ? "Done" : "Reorder"}</button>}
                  </div>
                </div>

                <div className={`products-grid${gridDensity === "compact" ? " products-grid-compact" : ""}`}>
                  {filteredProducts.map((product, index) => {
                    const visual = categoryStyle(product.category);
                    const inCart = cart.items.find((line) => line.productId === product.id)?.quantity ?? 0;
                    const isFavorite = favoriteProductIds.has(product.id);
                    return (
                      <article key={product.id} className={`product-card${keyboardSelectionActive && index === keyboardProductIndex ? " product-card-keyboard-selected" : ""}`}>
                        <button className="product-card-add" onClick={() => openProductQuantity(product)} disabled={product.stockQty <= 0} aria-label={`Add ${product.name} to ticket`}>
                          <div className={`product-art product-art-${visual.color}`}>
                            <span className="product-emoji">{productEmoji(product)}</span>
                            {inCart > 0 && <span className="product-cart-count">{inCart}×</span>}
                            <span className={`product-stock-pill${product.stockQty <= 5 ? " product-stock-low" : ""}${product.stockQty <= 0 ? " product-stock-out" : ""}`}>{product.stockQty > 0 ? `${product.stockQty} left` : "OUT"}</span>
                          </div>
                          <div className="product-card-copy">
                            <span className="product-category">{product.category}</span>
                            <strong>{product.name}</strong>
                            <div className="product-price-row"><span>{formatMoney(product.sellingPrice)} / {product.unit}</span><small>{product.stockQty} left</small></div>
                          </div>
                          <span className="product-add-icon"><Plus size={16} /></span>
                        </button>
                        {inCart > 0 && <button className="product-tile-decrement" onClick={() => changeQuantity(product.id, -1)} aria-label={`Remove one ${product.name} from ticket`} title={`In ticket: ${inCart}`}>−</button>}
                        <button className={`product-favorite-button${isFavorite ? " product-favorite-active" : ""}`} onClick={() => void toggleFavoriteProduct(product)} aria-label={`${isFavorite ? "Remove" : "Add"} ${product.name} ${isFavorite ? "from" : "to"} favorites`} aria-pressed={isFavorite}><Star size={16} fill={isFavorite ? "currentColor" : "none"} /></button>
                        <button className="product-details-button" onClick={() => {
                          if (!adminUnlocked) {
                            showToast("Unlock owner tools to edit product details.", "info");
                            return;
                          }
                          setEditingProduct(product);
                          setProductModalOpen(true);
                        }} aria-label={`Product details for ${product.name}`} title="Product details / edit">⋮</button>
                      </article>
                    );
                  })}
                  {filteredProducts.length === 0 && <div className="empty-products"><ShoppingBag size={24} /><strong>No products found</strong><span>Try a different name or category.</span>{search.trim() && <button className="button button-secondary" onClick={() => {
                    setEditingProduct(null);
                    setProductInitialName(search.trim());
                    if (adminUnlocked) {
                      setProductModalOpen(true);
                    } else {
                      setPendingAdminView("pos");
                      setQuickCreatePending(true);
                      setPinInput("");
                      setPinError("");
                      setPinOpen(true);
                    }
                  }}>Add “{search.trim()}” as new product</button>}</div>}
                </div>
                <div className="catalog-footer"><span><span className="keyboard-dot" /> Barcode scanner ready</span><span>Tap an item to add it to the ticket</span></div>
              </div>

              {mobileCartOpen && <button className="mobile-cart-scrim" onClick={() => setMobileCartOpen(false)} aria-label="Close ticket" />}
              <aside className={`cart-panel${mobileCartOpen ? " cart-panel-mobile-open" : ""}`}>
                <div className="cart-header">
                  <div><span className="eyebrow">CURRENT SALE</span><h2>New ticket <span>#{String(invoices.length + 1).padStart(4, "0")}</span></h2></div>
                  <div className="cart-header-actions">
                    {cart.items.length > 0 && <button className="cart-more-button" onClick={() => void parkCurrentCart()} aria-label="Park current ticket" title="Park current ticket"><Archive size={16} /></button>}
                    <button className="cart-more-button" onClick={() => {
                      if (mobileCartOpen) setMobileCartOpen(false);
                      else if (cart.items.length > 0 && window.confirm("Clear this ticket?")) persistCart(emptyCart());
                    }} aria-label={mobileCartOpen ? "Close ticket" : "Clear ticket"} title={mobileCartOpen ? "Close ticket" : "Clear ticket"}>{mobileCartOpen ? <X size={16} /> : <Trash2 size={16} />}</button>
                  </div>
                </div>
                <label className="customer-select-label">CUSTOMER <span>OPTIONAL</span></label>
                <div className="customer-select-wrap"><UserRound size={17} /><select value={cart.customerId ?? ""} onChange={(event) => { setSelectedCustomer(event.target.value); setCustomerHistoryOpen(false); }} aria-label="Choose a customer"><option value="">Walk-in customer</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}{customer.currentBalance > 0 ? ` · ${formatMoney(customer.currentBalance)} due` : ""}</option>)}</select><ChevronDown size={15} /></div>
                <div className="order-type-selector" aria-label="Order type">
                  {(["counter", "takeaway", "dine-in"] as OrderType[]).map((type) => <button type="button" key={type} className={orderType === type ? "order-type-active" : ""} onClick={() => {
                    setOrderType(type);
                    const tokenNumber = type === "counter" ? null : (cart.tokenNumber ?? (invoices.filter((invoice) => invoice.createdAt >= startOfLocalDay(Date.now()) && invoice.orderType === type).length + 1));
                    persistCart({ ...cart, orderType: type, tokenNumber });
                  }}>{type === "dine-in" ? "Dine-in" : type === "takeaway" ? "Takeaway" : "Counter"}</button>)}
                  {orderType !== "counter" && <strong>Token #{String(cart.tokenNumber ?? 1).padStart(2, "0")}</strong>}
                </div>
                {selectedCustomer && <div className="customer-balance-inline"><Wallet size={13} /><span>Khata balance</span><strong>{formatMoney(selectedCustomer.currentBalance)}</strong></div>}
                <div className="customer-lookup">
                  <button className="customer-lookup-toggle" onClick={() => setCustomerPickerOpen((open) => !open)} aria-expanded={customerPickerOpen}><Search size={13} /> Find by name or phone <ChevronDown size={12} className={customerPickerOpen ? "customer-repeat-chevron-open" : ""} /></button>
                  {customerPickerOpen && <div className="customer-lookup-list">
                    <input className="customer-lookup-input" value={customerLookup} onChange={(event) => setCustomerLookup(event.target.value)} placeholder="Type a name or phone…" aria-label="Search customers by name or phone" />
                    {filteredCustomerOptions.map((customer) => <button key={customer.id} onClick={() => { setSelectedCustomer(customer.id); setCustomerPickerOpen(false); setCustomerLookup(""); setCustomerHistoryOpen(false); }}><span><strong>{customer.name}</strong><small>{customer.phone || "No phone"}{customer.currentBalance > 0 ? ` · ${formatMoney(customer.currentBalance)} due` : ""}</small></span><Plus size={13} /></button>)}
                    {filteredCustomerOptions.length === 0 && <span className="customer-lookup-empty">No matching customer found.</span>}
                    <button className="customer-lookup-add" onClick={() => setCustomerModalOpen(true)}><Plus size={13} /> Add a customer</button>
                  </div>}
                  {!customerPickerOpen && <button className="customer-lookup-add-inline" onClick={() => setCustomerModalOpen(true)}><Plus size={13} /> Quick-add customer</button>}
                </div>
                {selectedCustomer && selectedCustomerInvoices.length > 0 && (
                  <section className="customer-repeat-panel">
                    <button className="customer-repeat-toggle" onClick={() => setCustomerHistoryOpen((open) => !open)} aria-expanded={customerHistoryOpen}>
                      <span><History size={14} /> Recent purchases <small>{selectedCustomerInvoices.length}</small></span><ChevronDown size={14} className={customerHistoryOpen ? "customer-repeat-chevron-open" : ""} />
                    </button>
                    {customerHistoryOpen && <div className="customer-repeat-list">{selectedCustomerInvoices.map((invoice) => (
                      <div className="customer-repeat-row" key={invoice.id}>
                        <span><strong>{formatShortDate(invoice.createdAt)} · {formatMoney(invoice.totalAmount)}</strong><small>{invoice.items.length} product lines</small></span>
                        <button onClick={() => repeatCustomerInvoice(invoice)}>Repeat basket</button>
                      </div>
                    ))}</div>}
                  </section>
                )}

                <div className="cart-items-area">
                  {parkedCartSummaries.length > 0 && (
                    <section className="parked-tickets" aria-label="Parked tickets">
                      <div className="parked-tickets-heading"><strong>Parked tickets</strong><span>{parkedCartSummaries.length} waiting</span></div>
                      {parkedCartSummaries.map((parked) => (
                        <button className="parked-ticket-row" key={parked.id} onClick={() => void resumeParkedCart(parked)}>
                          <span><strong>{parked.label}</strong><small>{parked.quantity} {parked.quantity === 1 ? "item" : "items"}</small></span>
                          <strong>{formatMoney(parked.total)}</strong>
                        </button>
                      ))}
                    </section>
                  )}
                  {cart.items.length === 0 ? (
                    <div className="empty-cart">
                      <div className="empty-cart-icon"><ShoppingCart size={22} /></div>
                      <strong>Your ticket is waiting</strong>
                      <span>Add products from the catalog<br />or scan a barcode to begin.</span>
                      <div className="empty-cart-shortcut"><kbd>F1</kbd> <span>Quick checkout</span></div>
                    </div>
                  ) : cart.items.map((line) => {
                    const product = products.find((item) => item.id === line.productId);
                    if (!product && !line.customName) return null;
                    const name = product?.name ?? line.customName ?? "Custom item";
                    const category = product?.category ?? line.customCategory ?? "Other";
                    const unit = product?.unit ?? line.customUnit ?? "item";
                    const unitPrice = line.unitPriceOverride ?? product?.sellingPrice ?? 0;
                    const visual = categoryStyle(category);
                    return (
                      <div className="cart-line" key={line.productId}>
                        <div className={`cart-line-art product-art-${visual.color}`}>{product ? productEmoji(product) : "✳️"}</div>
                        <div className="cart-line-details"><strong>{name}</strong><span>{formatMoney(unitPrice)} / {unit}</span>{line.note && <small className="cart-line-note">{line.note}</small>}<button className="cart-line-note-button" onClick={() => updateCartItemNote(line.productId)}>{line.note ? "Edit note" : "Add note"}</button><div className="quantity-control"><button onClick={() => changeQuantity(line.productId, -1)} aria-label={`Remove one ${name}`}><Minus size={13} /></button><span>{line.quantity}</span><button onClick={() => changeQuantity(line.productId, 1)} aria-label={`Add one ${name}`}><Plus size={13} /></button></div></div>
                        <div className="cart-line-total"><strong>{formatMoney(unitPrice * line.quantity)}</strong><button onClick={() => changeQuantity(line.productId, -line.quantity)} aria-label={`Remove ${name}`}><X size={14} /></button></div>
                      </div>
                    );
                  })}
                </div>

                {cart.items.length > 0 && (
                  <div className="cart-summary">
                    <div className="cart-summary-row"><span>Subtotal <small>({cartQuantity} {cartQuantity === 1 ? "item" : "items"})</small></span><strong>{formatMoney(cartSubtotal)}</strong></div>
                    <div className="discount-row">
                      {discountOpen ? <div className="discount-editor">
                        <label className="discount-input-wrap"><Tag size={14} /><span>Discount{adminUnlocked ? "" : " · 5% max"}</span><input type="number" min="0" max={maximumDiscount} step="1" value={cart.discount || ""} onChange={(event) => persistCart({ ...cart, discount: Math.min(maximumDiscount, Math.max(0, Number(event.target.value) || 0)) })} placeholder="0" /><button onClick={() => { persistCart({ ...cart, discount: 0 }); setDiscountOpen(false); }} aria-label="Remove discount"><X size={13} /></button></label>
                        <div className="discount-presets" aria-label="Quick discount percentages">{(adminUnlocked ? [5, 10, 15, 20] : [5]).map((percent) => <button type="button" key={percent} onClick={() => persistCart({ ...cart, discount: Math.min(maximumDiscount, Math.round(cartSubtotal * percent / 100)) })}>{percent}%</button>)}</div>
                      </div> : <button className="add-discount" onClick={() => setDiscountOpen(true)}><Tag size={14} /> Add discount{adminUnlocked ? "" : " · 5% max"}</button>}
                      {cart.discount > 0 && <strong className="discount-amount">−{formatMoney(cart.discount)}</strong>}
                    </div>
                    <div className="cart-total-row"><span>Total due</span><strong>{formatMoney(cartTotal)}</strong></div>
                    {flagEnabled("enable_gst") && <div className="gst-note"><Check size={12} /> GST-ready sale summary</div>}
                    <div className="payment-label-row"><span>PAYMENT METHOD</span><span>Choose to continue</span></div>
                    <div className="payment-methods">
                      <button className="payment-method" onClick={() => beginPayment("cash")}><Banknote size={18} /><span>Cash</span></button>
                      <button className="payment-method" onClick={() => beginPayment("upi")}><QrCode size={18} /><span>UPI</span></button>
                      {flagEnabled("enable_khata") && <button className="payment-method" onClick={() => beginPayment("khata")}><Wallet size={18} /><span>Khata</span></button>}
                      <button className="payment-method" onClick={() => beginPayment("split")}><CreditCard size={18} /><span>Split</span></button>
                    </div>
                    <div className="cart-footnote"><ShieldCheck size={14} /><span>Saved instantly on this device</span></div>
                  </div>
                )}
              </aside>
            </section>
          )}

          {activeView === "inventory" && (
            <>
            <RestockPlanner products={products} invoices={invoices} operations={operations} />
            <AdminMarginReview
              products={products}
              invoices={invoices}
              operations={operations}
              onUpdateSellingPrice={updateProductSellingPrice}
            />
            <InventoryView
              products={products}
              search={inventorySearch}
              onSearch={setInventorySearch}
              onAdd={() => { setEditingProduct(null); setProductModalOpen(true); }}
              onEdit={(product) => { setEditingProduct(product); setProductModalOpen(true); }}
              onRemove={removeProduct}
              onImportCsv={importProductsCsv}
            />
            </>
          )}

          {activeView === "customers" && (
            <CustomersView
              customers={customers}
              invoices={invoices}
              search={customerSearch}
              onSearch={setCustomerSearch}
              onAdd={() => setCustomerModalOpen(true)}
            />
          )}

          {activeView === "reports" && <>
            <ReportsView invoices={invoices} products={products} customers={customers} operations={operations} onPrint={() => window.print()} />
            <OwnerInsights invoices={invoices} products={products} operations={operations} />
            {signedInStaff.role === "owner" && activeStoreId && <OwnerWorkbench storeId={activeStoreId} products={products} invoices={invoices} operations={operations} />}
          </>}

          {activeView === "operations" && (
            <OperationsView
              products={products}
              customers={customers}
              invoices={invoices}
              operations={operations}
              onStockAdjustment={saveStockAdjustment}
              onReceivePurchase={receivePurchase}
              onExpense={recordExpense}
              onReturn={recordReturn}
              onCustomerPayment={recordCustomerPayment}
              onCashClose={recordCashClose}
            />
          )}

          {activeView === "team" && (
            <TeamAttendanceView
              demoMode={demoMode}
              staff={staff}
              shifts={shifts}
              onAddStaff={() => setStaffModalOpen(true)}
              onUpdateRate={updateStaffRate}
              onToggleActive={setStaffActive}
              onCloseShift={closeStaffShift}
            />
          )}

          {activeView === "growth" && (
            <OwnerGrowthWorkflows
              storeId={activeStoreId ?? ""}
              products={products}
              customers={customers}
              invoices={invoices}
              operations={operations}
              onNavigate={requestView}
            />
          )}

          {activeView === "settings" && (
            <SettingsView
              shop={shop}
              flags={flags.length ? flags : featureFallbacks}
              platformFeatureAccess={activeAccess.features}
              staff={staff}
              demoMode={demoMode}
              syncLabel={syncLabel}
              syncError={sync.lastError}
              pendingCount={sync.pendingCount}
              simulateOffline={simulateOffline}
              onSimulateOfflineChange={setSimulateOffline}
              themeMode={themeMode}
              language={language}
              onThemeModeChange={setThemeMode}
              onLanguageChange={setLanguage}
              onSaveShop={saveShopProfile}
              onToggleFeature={toggleFeature}
              onAddStaff={() => setStaffModalOpen(true)}
              onChangeOwnerPin={() => setPinChangeOpen(true)}
              onPrintTest={() => void printThermalReceipt()}
              printerBusy={printerBusy}
              onSignOut={() => demoMode ? exitDemoMode() : void supabase?.auth.signOut()}
            />
          )}
        </div>
      </main>

      {cart.items.length > 0 && !mobileCartOpen && (
        <button className="mobile-cart-fab" onClick={() => setMobileCartOpen(true)}><ShoppingCart size={17} /><span>View ticket</span><b>{cartQuantity}</b><strong>{formatMoney(cartTotal)}</strong></button>
      )}

      {demoResetConfirmOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setDemoResetConfirmOpen(false)}>
          <section className="modal-card" role="alertdialog" aria-modal="true" aria-labelledby="demo-reset-title">
            <div className="modal-heading"><div><span className="eyebrow">LOCAL DEMO</span><h2 id="demo-reset-title">Reset demo data?</h2></div><button className="icon-button" onClick={() => setDemoResetConfirmOpen(false)} aria-label="Cancel reset"><X size={18} /></button></div>
            <p>This restores the original sample data and removes changes made in this demo on this device only.</p>
            <div className="modal-actions"><button className="button button-secondary" type="button" onClick={() => setDemoResetConfirmOpen(false)}>Cancel</button><button className="button button-primary" type="button" onClick={() => void resetDemoMode()}>Reset demo</button></div>
          </section>
        </div>
      )}
      {roleSwitcherOpen && demoMode && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setRoleSwitcherOpen(false)}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="role-switch-title">
            <div className="modal-heading"><div><span className="eyebrow">DEMO TEAM</span><h2 id="role-switch-title">Switch staff</h2></div><button className="icon-button" onClick={() => setRoleSwitcherOpen(false)} aria-label="Close"><X size={18} /></button></div>
            <p>Choose a demo role. You’ll confirm the next staff member’s PIN before accessing the register.</p>
            <div className="demo-role-list">{staff.filter((member) => member.active).map((member) => (
              <button type="button" key={member.id} className="demo-role-option" onClick={() => void switchDemoStaff(member)}>
                <span className="profile-avatar">{initials(member.name)}</span><span><strong>{member.name}</strong><small>{member.role === "owner" ? "Shop owner" : member.role === "admin" ? "Administrator" : "Cashier"}</small></span>{member.id === signedInStaff.id && <small>Current</small>}
              </button>
            ))}</div>
            <p className="staff-switch-note">The current shift is ended before switching. Each person still signs in with their own PIN.</p>
          </section>
        </div>
      )}
      {cameraOpen && <CameraScanner continuous={continuousScan} onContinuousChange={setContinuousScan} onDetected={handleScannedValue} onClose={() => setCameraOpen(false)} />}
      {recentReceiptsOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setRecentReceiptsOpen(false)}>
          <section className="modal-card recent-receipts-modal" role="dialog" aria-modal="true" aria-labelledby="recent-receipts-title">
            <div className="modal-heading"><div><span className="eyebrow">LOCAL SALES HISTORY</span><h2 id="recent-receipts-title">Recent receipts</h2></div><button className="icon-button" onClick={() => setRecentReceiptsOpen(false)} aria-label="Close recent receipts"><X size={18} /></button></div>
            <div className="recent-receipts-list">{invoices.slice(0, 20).map((invoice) => (
              <article className="recent-receipt-row" key={invoice.id}>
                <span className="recent-receipt-copy"><strong>{invoice.customerName ?? "Walk-in customer"} · {formatMoney(invoice.totalAmount)}</strong><small>{formatDateTime(invoice.createdAt)} · #{invoice.id.slice(0, 8).toUpperCase()} · {getPaymentLabel(invoice.paymentMode)}</small></span>
                <span className="recent-receipt-actions">
                <button type="button" onClick={() => { setRecentReceiptsOpen(false); repeatCustomerInvoice(invoice); }}><ShoppingCart size={13} /> Repeat</button>
                <button type="button" onClick={() => void downloadReceiptPdf(invoice)} disabled={invoiceActionBusy}><Download size={13} /> PDF</button>
                  {flagEnabled("enable_thermal_print") && <button type="button" onClick={() => void printThermalReceipt(invoice)} disabled={printerBusy}><Printer size={13} /> Print</button>}
                </span>
              </article>
            ))}</div>
            <p className="recent-receipt-note">Receipts are available from sales saved on this device. Choose a customer name to see that customer’s previous basket in checkout.</p>
          </section>
        </div>
      )}
      {pinOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            setPinOpen(false);
            setQuickCreatePending(false);
            setProductInitialName("");
          }
        }}>
          <section className="modal-card pin-modal" role="dialog" aria-modal="true" aria-labelledby="pin-title">
            <div className="pin-shield"><LockKeyhole size={24} /></div>
            <button className="modal-close pin-close" onClick={() => { setPinOpen(false); setQuickCreatePending(false); setProductInitialName(""); }} aria-label="Close"><X size={18} /></button>
            <span className="eyebrow">OWNER ACCESS</span>
            <h2 id="pin-title">A little privacy, please.</h2>
            <p>Enter your owner PIN to open the admin dashboard and shop management tools.</p>
            <form onSubmit={(event) => void unlockAdmin(event)}>
              <label className="form-label" htmlFor="owner-pin">4-digit PIN</label>
              <input autoFocus id="owner-pin" className="pin-input" inputMode="numeric" type="password" maxLength={8} value={pinInput} onChange={(event) => { setPinInput(event.target.value.replace(/\D/g, "")); setPinError(""); }} placeholder="••••" />
              {pinError && <p className="form-error">{pinError}</p>}
              <button className="button button-primary button-full" type="submit" disabled={pinInput.length < 4}><LockKeyhole size={16} /> Unlock owner tools</button>
            </form>
            <div className="pin-hint"><KeyRound size={13} /> {activeAccess?.ownerPinHash ? "Use the four-digit owner PIN provided when your store was set up." : <>Legacy store PIN: <strong>0427</strong>.</>} You can change it in team settings.</div>
          </section>
        </div>
      )}
      {customItemOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setCustomItemOpen(false)}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="custom-item-title">
            <div className="modal-heading"><div><span className="eyebrow">ONE-OFF SALE</span><h2 id="custom-item-title">Add a custom item</h2></div><button className="icon-button" onClick={() => setCustomItemOpen(false)} aria-label="Close"><X size={18} /></button></div>
            <form className="editor-form" onSubmit={(event) => { event.preventDefault(); addCustomItem(); }}>
              <label className="form-label">ITEM NAME<input className="form-input" value={customItemName} onChange={(event) => setCustomItemName(event.target.value)} placeholder="e.g. Delivery charge" autoFocus required /></label>
              <div className="form-two-columns">
                <label className="form-label">PRICE (₹)<input className="form-input" type="number" min="0" step="0.01" value={customItemPrice} onChange={(event) => setCustomItemPrice(event.target.value)} placeholder="0.00" required /></label>
                <label className="form-label">QUANTITY<input className="form-input" type="number" min="0.001" step="0.001" value={customItemQuantity} onChange={(event) => setCustomItemQuantity(event.target.value)} required /></label>
              </div>
              <label className="form-label">UNIT<input className="form-input" value={customItemUnit} onChange={(event) => setCustomItemUnit(event.target.value)} placeholder="item, service, kg…" /></label>
              <p className="customer-modal-note"><ShieldCheck size={15} /> Custom items are saved with this ticket and do not change catalog stock.</p>
              <div className="modal-action-row"><button type="button" className="button button-secondary" onClick={() => setCustomItemOpen(false)}>Cancel</button><button type="submit" className="button button-primary"><Plus size={16} /> Add to ticket</button></div>
            </form>
          </section>
        </div>
      )}
      {quantityModalProduct && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setQuantityModalProduct(null)}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="measured-quantity-title">
            <div className="modal-heading"><div><span className="eyebrow">WEIGHED / MEASURED ITEM</span><h2 id="measured-quantity-title">{quantityModalProduct.name}</h2></div><button className="icon-button" onClick={() => setQuantityModalProduct(null)} aria-label="Close"><X size={18} /></button></div>
            <p className="quantity-price-note">{formatMoney(quantityModalProduct.sellingPrice)} per {quantityModalProduct.unit} · {quantityModalProduct.stockQty} {quantityModalProduct.unit} available</p>
            <div className="quantity-presets">
              {( /^(kg|l|litre|liter)$/i.test(quantityModalProduct.unit.trim())
                ? [{ value: 0.25, label: "250 g / ml" }, { value: 0.5, label: "500 g / ml" }, { value: 1, label: `1 ${quantityModalProduct.unit}` }]
                : [{ value: 250, label: `250 ${quantityModalProduct.unit}` }, { value: 500, label: `500 ${quantityModalProduct.unit}` }, { value: 1000, label: `1,000 ${quantityModalProduct.unit}` }]
              ).map((preset) => <button key={preset.value} className="button button-secondary" onClick={() => addMeasuredQuantity(preset.value)}>{preset.label}</button>)}
            </div>
            <form className="editor-form" onSubmit={(event) => { event.preventDefault(); addMeasuredQuantity(Number(quantityInput)); }}>
              <label className="form-label">CUSTOM QUANTITY ({quantityModalProduct.unit})<input className="form-input" type="number" min="0.001" step="0.001" value={quantityInput} onChange={(event) => setQuantityInput(event.target.value)} required autoFocus /></label>
              <div className="modal-action-row"><button type="button" className="button button-secondary" onClick={() => setQuantityModalProduct(null)}>Cancel</button><button type="submit" className="button button-primary"><Plus size={16} /> Add measured quantity</button></div>
            </form>
          </section>
        </div>
      )}
      {productModalOpen && <ProductEditorModal key={editingProduct?.id ?? `new-${productInitialName}`} product={editingProduct} initialName={productInitialName} onClose={() => { setProductModalOpen(false); setEditingProduct(null); setProductInitialName(""); }} onSave={saveProduct} />}
      {customerModalOpen && <CustomerEditorModal onClose={() => setCustomerModalOpen(false)} onSave={saveCustomer} />}
      {staffModalOpen && <StaffEditorModal onClose={() => setStaffModalOpen(false)} onSave={saveStaffMember} />}
      {pinChangeOpen && <OwnerPinModal onClose={() => setPinChangeOpen(false)} onSave={saveOwnerPin} />}
      {paymentMode && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setPaymentMode(null)}>
          <section className="modal-card payment-modal" role="dialog" aria-modal="true" aria-labelledby="payment-title">
            <div className="modal-heading">
              <div><span className="eyebrow">COMPLETE SALE · {getPaymentLabel(paymentMode).toUpperCase()}</span><h2 id="payment-title">{paymentMode === "upi" ? "Collect with UPI" : paymentMode === "khata" ? "Add to customer khata" : paymentMode === "split" ? "Split the tender" : "Take cash payment"}</h2></div>
              <button className="icon-button" onClick={() => setPaymentMode(null)} aria-label="Close payment"><X size={18} /></button>
            </div>
            <div className="payment-total-card"><span>AMOUNT TO COLLECT</span><strong>{formatMoney(cartTotal)}</strong><small>{cartQuantity} items · Ticket #{String(invoices.length + 1).padStart(4, "0")}</small></div>
            {paymentMode === "cash" && (
              <div className="cash-entry">
                <label className="form-label" htmlFor="cash-given">Cash received</label>
                <div className="cash-input-wrap"><span>₹</span><input id="cash-given" type="number" min={cartTotal} step="1" value={cashGiven} onChange={(event) => setCashGiven(event.target.value)} autoFocus /></div>
                <div className="cash-tender-presets" aria-label="Quick cash amounts">{quickCashAmounts.map((amount, index) => (
                  <button type="button" key={amount} className="cash-tender-preset" onClick={() => setCashGiven(String(amount))} disabled={amount < cartTotal} aria-label={`Set cash received to ${index === 0 ? "exact amount" : formatMoney(amount)}`}>{index === 0 ? "Exact" : formatMoney(amount)}</button>
                ))}</div>
                <div className="change-due-row"><span>Change due</span><strong>{formatMoney(Math.max(0, (Number(cashGiven) || 0) - cartTotal))}</strong></div>
              </div>
            )}
            {paymentMode === "upi" && (
              <div className="upi-payment-content">
                {shop?.upiId.trim() ? (
                  <>
                    <div className="qr-card"><QRCodeSVG value={`upi://pay?pa=${encodeURIComponent(shop.upiId)}&pn=${encodeURIComponent(shop.shopName)}&am=${cartTotal.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Kokan POS ${String(invoices.length + 1).padStart(4, "0")}`)}`} size={174} level="M" includeMargin /></div>
                    <div className="upi-instructions"><strong>Scan with any UPI app</strong><span>{shop.upiId}</span><small>Confirm the payment arrived before completing this sale.</small></div>
                  </>
                ) : <div className="upi-missing"><CircleAlert size={20} /><strong>UPI ID not set up yet</strong><span>Add your UPI ID in Settings to create a payment QR.</span></div>}
              </div>
            )}
            {paymentMode === "khata" && (
              <div className="khata-confirmation"><div className="customer-avatar">{initials(selectedCustomer?.name ?? "?")}</div><div><span>CHARGE TO</span><strong>{selectedCustomer?.name ?? "Choose a customer"}</strong><small>Current balance {formatMoney(selectedCustomer?.currentBalance ?? 0)} · New balance {formatMoney((selectedCustomer?.currentBalance ?? 0) + cartTotal)}</small></div><Wallet size={19} /></div>
            )}
            {paymentMode === "split" && (
              <div className="split-tender-entry">
                <label className="form-label">CASH<input className="form-input" type="number" min="0" step="0.01" value={splitCash} onChange={(event) => setSplitCash(event.target.value)} placeholder="0.00" /></label>
                <label className="form-label">UPI<input className="form-input" type="number" min="0" step="0.01" value={splitUpi} onChange={(event) => setSplitUpi(event.target.value)} placeholder="0.00" /></label>
                <label className="form-label">KHATA<input className="form-input" type="number" min="0" step="0.01" value={splitKhata} onChange={(event) => setSplitKhata(event.target.value)} disabled={!selectedCustomer} placeholder={selectedCustomer ? "0.00" : "Select customer"} /></label>
                <div className="split-tender-total"><span>Allocated</span><strong>{formatMoney((Number(splitCash) || 0) + (Number(splitUpi) || 0) + (Number(splitKhata) || 0))}</strong><small>{formatMoney(Math.max(0, cartTotal - ((Number(splitCash) || 0) + (Number(splitUpi) || 0) + (Number(splitKhata) || 0))))} remaining</small></div>
              </div>
            )}
            <button className="button button-primary button-full payment-confirm-button" onClick={() => void finishSale()} disabled={saleSaving || (paymentMode === "upi" && !shop?.upiId.trim()) || (paymentMode === "khata" && !selectedCustomer) || (paymentMode === "cash" && (Number(cashGiven) || 0) < cartTotal) || (paymentMode === "split" && Math.abs(((Number(splitCash) || 0) + (Number(splitUpi) || 0) + (Number(splitKhata) || 0)) - cartTotal) > 0.01)}>
              {saleSaving ? <><span className="button-spinner" /> Saving sale on this device…</> : <><CheckCircle2 size={17} /> {paymentMode === "khata" ? "Charge customer" : paymentMode === "upi" ? "Payment received · Complete sale" : paymentMode === "split" ? "Complete split-tender sale" : "Complete cash sale"}</>}
            </button>
            <p className="offline-payment-note"><ShieldCheck size={13} /> {demoMode ? "Demo sales stay on this device and never sync." : "Sale is recorded locally first. Sync happens in the background."}</p>
          </section>
        </div>
      )}
      {successfulInvoice && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setSuccessfulInvoice(null)}>
          <section className="modal-card sale-success-modal receipt-print" role="dialog" aria-modal="true" aria-labelledby="sale-success-title">
            <div className="success-checkmark"><Check size={28} /></div>
            <span className="eyebrow">SALE SAVED ON THIS DEVICE</span>
            <h2 id="sale-success-title">Lovely. That’s a sale.</h2>
            <p className="success-ticket">Ticket #{successfulInvoice.id.slice(0, 8).toUpperCase()} <span>·</span> {formatDateTime(successfulInvoice.createdAt)}</p>
            <div className="success-receipt-summary">
              <div><span>{successfulInvoice.items.reduce((sum, item) => sum + item.quantity, 0)} items</span><strong>{formatMoney(successfulInvoice.totalAmount)}</strong></div>
              <div><span>Paid by</span><strong>{getPaymentLabel(successfulInvoice.paymentMode)}</strong></div>
              {successfulInvoice.customerName && <div><span>Customer</span><strong>{successfulInvoice.customerName}</strong></div>}
              <div><span>Sync status</span><strong className="receipt-local-status"><span /> Saved locally</strong></div>
            </div>
            <div className="success-actions">
              {flagEnabled("enable_thermal_print") && <button className="button button-secondary" onClick={() => void printThermalReceipt(successfulInvoice)} disabled={printerBusy}>{printerBusy ? <span className="button-spinner" /> : <Printer size={16} />} Print receipt</button>}
              <button className="button button-secondary" onClick={() => void downloadReceiptPdf(successfulInvoice)} disabled={invoiceActionBusy}>{invoiceActionBusy ? <span className="button-spinner" /> : <Download size={16} />} Download PDF</button>
              <button className="button button-secondary" onClick={() => void shareReceiptPdf(successfulInvoice)} disabled={invoiceActionBusy}>{invoiceActionBusy ? <span className="button-spinner" /> : <Share2 size={16} />} Share PDF</button>
              <button className="button button-primary" onClick={() => setSuccessfulInvoice(null)}>New sale <ArrowUpRight size={16} /></button>
            </div>
            {receiptWhatsAppUrl(successfulInvoice) ? (
              <a className="button button-secondary receipt-whatsapp-link" href={receiptWhatsAppUrl(successfulInvoice) ?? undefined} target="_blank" rel="noreferrer"><MessageCircle size={15} /> Open customer WhatsApp</a>
            ) : successfulInvoice.customerName ? (
              <p className="receipt-share-hint">A customer phone number is needed for the WhatsApp shortcut. Use Share PDF to choose another app.</p>
            ) : null}
            <p className="receipt-share-hint">On supported phones, Share PDF lets you send the file directly using WhatsApp. Otherwise, download the PDF and attach it in the customer chat.</p>
            <p className="receipt-thanks">{shop?.shopName ?? "Kokan Corner"} · Thank you for shopping local 🌿</p>
          </section>
        </div>
      )}
      {toast && <div className={`toast toast-${toast.kind}`} role="status"><span className="toast-icon">{toast.kind === "success" ? <Check size={15} /> : toast.kind === "error" ? <CircleAlert size={15} /> : <Sparkles size={15} />}</span><span>{toast.message}</span><button onClick={() => setToast(null)} aria-label="Dismiss message"><X size={14} /></button></div>}
    </div>
  );
}

function StaffSignInScreen({
  demoMode,
  shopName,
  staff,
  name,
  pin,
  error,
  lockedUntil,
  onNameChange,
  onPinChange,
  onSubmit,
  onOwnerSignOut,
}: {
  demoMode: boolean;
  shopName: string;
  staff: StaffMember[];
  name: string;
  pin: string;
  error: string;
  lockedUntil: number;
  onNameChange: (value: string) => void;
  onPinChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onOwnerSignOut: () => void;
}) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (lockedUntil <= Date.now()) return;
    const timer = window.setInterval(() => {
      const currentTime = Date.now();
      setNow(currentTime);
      if (currentTime >= lockedUntil) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [lockedUntil]);
  const isLocked = now < lockedUntil;
  const activeCount = staff.filter((member) => member.active).length;
  return (
    <main className="staff-login-screen">
      <section className="staff-login-card">
        <div className="developer-brand"><KokanMark className="developer-brand-mark" /><span><strong>Kokan POS</strong><small>STAFF CHECK-IN</small></span></div>
        <span className="section-eyebrow">WELCOME TO YOUR SHIFT</span>
        <h1>{shopName}</h1>
        <p>Enter your name and personal PIN. We’ll record your clock-in on this device.</p>
        {demoMode && <div className="demo-login-hint" role="note"><Sparkles size={15} /><span><strong>Demo logins</strong> Owner: Asha Sawant / 0427 · Cashier: Ravi Patil / 1234 · Admin: Meera Kulkarni / 2345</span></div>}
        <form className="access-form" onSubmit={onSubmit}>
          <label className="form-label">YOUR NAME<input className="form-input" autoComplete="username" value={name} onChange={(event) => onNameChange(event.target.value)} required autoFocus placeholder="Enter your name" /></label>
          <label className="form-label">PERSONAL PIN<input className="form-input" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(event) => onPinChange(event.target.value)} required minLength={4} maxLength={8} placeholder="4–8 digits" /></label>
          <div className="staff-pin-pad" aria-label="On-screen PIN pad">{["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "backspace"].map((key) => (
            <button type="button" key={key} aria-label={key === "clear" ? "Clear PIN" : key === "backspace" ? "Delete last PIN digit" : `Enter PIN digit ${key}`} onClick={() => onPinChange(key === "clear" ? "" : key === "backspace" ? pin.slice(0, -1) : `${pin}${key}`)}>
              {key === "clear" ? "Clear" : key === "backspace" ? "⌫" : key}
            </button>
          ))}</div>
          {error && <div className="access-alert access-alert-error" role="alert">{error}</div>}
          <button className="button button-primary button-full" type="submit" disabled={isLocked || pin.length < 4 || !name.trim()}>
            {isLocked ? "Please wait before retrying" : "Sign in & start shift"} <ArrowUpRight size={16} />
          </button>
        </form>
        <div className="staff-login-note"><Clock3 size={15} /><span>{activeCount} active team {activeCount === 1 ? "member" : "members"} · {demoMode ? "Demo attendance stays on this device." : "Attendance saves locally first and syncs when online."}</span></div>
        <button className="text-button staff-login-signout" type="button" onClick={onOwnerSignOut}>{demoMode ? "Exit demo" : "Sign out of the store account"}</button>
      </section>
    </main>
  );
}

function TeamAttendanceView({
  demoMode,
  staff,
  shifts,
  onAddStaff,
  onUpdateRate,
  onToggleActive,
  onCloseShift,
}: {
  demoMode: boolean;
  staff: StaffMember[];
  shifts: StaffShift[];
  onAddStaff: () => void;
  onUpdateRate: (member: StaffMember, hourlyRate: number) => void;
  onToggleActive: (member: StaffMember) => void;
  onCloseShift: (shift: StaffShift) => void;
}) {
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>({});
  const monthStartDate = new Date();
  monthStartDate.setDate(1);
  monthStartDate.setHours(0, 0, 0, 0);
  const monthStart = monthStartDate.getTime();
  const monthEndDate = new Date(monthStartDate);
  monthEndDate.setMonth(monthEndDate.getMonth() + 1);
  const monthEnd = monthEndDate.getTime();
  const thisMonth = shifts.filter((shift) => shift.endedAt !== null && shift.endedAt > monthStart && shift.startedAt < monthEnd);
  const shiftDurationMs = (shift: StaffShift) => shift.endedAt ? Math.max(0, shift.endedAt - shift.startedAt) : 0;
  const monthDurationMs = (shift: StaffShift) => shift.endedAt
    ? Math.max(0, Math.min(shift.endedAt, monthEnd) - Math.max(shift.startedAt, monthStart))
    : 0;
  const monthlyHours = thisMonth.reduce((sum, shift) => sum + monthDurationMs(shift) / 3_600_000, 0);
  const monthlyGross = thisMonth.reduce((sum, shift) => sum + monthDurationMs(shift) / 3_600_000 * shift.hourlyRate, 0);
  const activeShifts = shifts.filter((shift) => shift.endedAt === null);
  const exportAttendance = () => {
    const rows = [
      ["Staff", "Clock in", "Clock out", "Hours", "Hourly rate", "Estimated gross pay"],
      ...shifts.map((shift) => {
        const hours = shiftDurationMs(shift) / 3_600_000;
        return [
          shift.staffName,
          new Date(shift.startedAt).toISOString(),
          shift.endedAt ? new Date(shift.endedAt).toISOString() : "Still clocked in",
          hours.toFixed(2),
          shift.hourlyRate.toFixed(2),
          (hours * shift.hourlyRate).toFixed(2),
        ];
      }),
    ];
    const blob = new Blob([`\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `kokan-pos-attendance-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="admin-page team-attendance-page">
      <div className="page-action-row">
        <div><span className="section-eyebrow">SHIFTS & ESTIMATED PAY</span><h2>Look after your team.</h2><p>Attendance is stored on this device. Payroll figures are estimates, not payslips.</p></div>
        <div className="team-actions"><button className="button button-secondary" onClick={exportAttendance} disabled={!shifts.length}><Download size={16} /> Export attendance</button><button className="button button-primary" onClick={onAddStaff}><Plus size={16} /> Add team member</button></div>
      </div>
      <div className="metric-grid three-metrics">
        <MetricCard icon={<Users size={19} />} label="Active team" value={String(staff.filter((member) => member.active).length)} detail={`${activeShifts.length} currently clocked in`} tone="green" />
        <MetricCard icon={<Clock3 size={19} />} label="Hours this month" value={monthlyHours.toFixed(1)} detail={`${thisMonth.length} completed shifts`} tone="blue" />
        <MetricCard icon={<Wallet size={19} />} label="Estimated gross pay" value={formatMoney(monthlyGross)} detail="Based on each shift’s saved rate" tone="violet" />
      </div>
      <section className="data-card team-management-card">
        <div className="data-card-toolbar"><div><h3>Team access & hourly rates</h3><span>Staff sign in with their name and PIN; PINs are never displayed here.</span></div></div>
        <div className="team-management-list">
          {staff.map((member) => (
            <div className={`team-management-row${!member.active ? " team-management-row-inactive" : ""}`} key={member.id}>
              <div className={`team-avatar ${member.role === "owner" ? "team-avatar-owner" : ""}`}>{initials(member.name)}</div>
              <div className="team-person"><strong>{member.name}</strong><span>{member.role === "owner" ? "Shop owner" : member.role === "admin" ? "Administrator" : "Cashier"} · {member.active ? "Active" : "Inactive"}</span></div>
              <label className="team-rate-field"><span>₹ / hour</span><input type="number" min="0" step="0.01" value={rateDrafts[member.id] ?? String(member.hourlyRate ?? 0)} onChange={(event) => setRateDrafts((current) => ({ ...current, [member.id]: event.target.value }))} aria-label={`Hourly rate for ${member.name}`} /></label>
              <button className="button button-secondary team-save-rate" onClick={() => onUpdateRate(member, Number(rateDrafts[member.id] ?? member.hourlyRate ?? 0))}>Save rate</button>
              {member.role !== "owner" && <button className={`button ${member.active ? "button-secondary" : "button-primary"} team-active-toggle`} onClick={() => onToggleActive(member)}>{member.active ? "Deactivate" : "Reactivate"}</button>}
            </div>
          ))}
          {!staff.length && <div className="admin-empty-state"><Users size={22} /><strong>No team members yet</strong><span>Add a cashier to start recording shifts.</span></div>}
        </div>
      </section>
      <section className="data-card attendance-history-card">
        <div className="data-card-toolbar"><div><h3>Recent shifts</h3><span>Latest clock-ins and clock-outs, including any active shift</span></div></div>
        {shifts.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>TEAM MEMBER</th><th>CLOCK IN</th><th>CLOCK OUT</th><th>HOURS</th><th>RATE</th><th>EST. GROSS</th><th>ACTION</th></tr></thead><tbody>
          {shifts.slice(0, 50).map((shift) => {
            const hours = shiftDurationMs(shift) / 3_600_000;
            return <tr key={shift.id}><td><strong>{shift.staffName}</strong></td><td>{formatDateTime(shift.startedAt)}</td><td>{shift.endedAt ? formatDateTime(shift.endedAt) : <span className="sync-status sync-status-pending"><span /> Clocked in</span>}</td><td>{shift.endedAt ? hours.toFixed(2) : "In progress"}</td><td>{formatMoney(shift.hourlyRate)}</td><td><strong>{shift.endedAt ? formatMoney(hours * shift.hourlyRate) : "—"}</strong></td><td>{!shift.endedAt && <button className="table-action" onClick={() => onCloseShift(shift)} aria-label={`Record clock-out for ${shift.staffName}`} title="Record clock-out"><LogOut size={15} /></button>}</td></tr>;
          })}
        </tbody></table></div> : <div className="admin-empty-state"><Clock3 size={22} /><strong>No shifts recorded yet</strong><span>Team members’ shifts appear here after they sign in.</span></div>}
      </section>
      <p className="attendance-disclaimer"><ShieldCheck size={14} /> {demoMode ? "Demo attendance and hourly rates remain on this device; the export is a backup." : "Attendance and hourly rates sync when online; the export is a backup."} Gross pay is an estimate and does not include breaks, overtime, deductions, or payroll compliance calculations.</p>
    </section>
  );
}

function AdminDashboard({
  demoMode,
  storeId,
  shop,
  products,
  customers,
  invoices,
  staff,
  isOnline,
  syncLabel,
  pendingCount,
  onNavigate,
  onAddProduct,
  onAddCustomer,
  onAddStaff,
}: {
  demoMode: boolean;
  storeId: string;
  shop: ShopProfile | null;
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  staff: StaffMember[];
  isOnline: boolean;
  syncLabel: string;
  pendingCount: number;
  onNavigate: (view: View) => void;
  onAddProduct: () => void;
  onAddCustomer: () => void;
  onAddStaff: () => void;
}) {
  const todayStart = startOfLocalDay();
  const tomorrowStart = todayStart + 24 * 60 * 60 * 1000;
  const todayInvoices = invoices.filter((invoice) => invoice.createdAt >= todayStart && invoice.createdAt < tomorrowStart);
  const todaySales = todayInvoices.reduce((sum, invoice) => sum + invoice.totalAmount, 0);
  const lowStockProducts = products.filter((product) => product.stockQty <= 5).sort((a, b) => a.stockQty - b.stockQty);
  const outstandingBalance = customers.reduce((sum, customer) => sum + customer.currentBalance, 0);
  const activeStaff = staff.filter((member) => member.active);
  const lastSevenDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    const start = date.getTime();
    const end = start + 24 * 60 * 60 * 1000;
    return {
      date,
      revenue: invoices
        .filter((invoice) => invoice.createdAt >= start && invoice.createdAt < end)
        .reduce((sum, invoice) => sum + invoice.totalAmount, 0),
    };
  });
  const maxDailySales = Math.max(...lastSevenDays.map((day) => day.revenue), 1);
  const recentInvoices = invoices.slice(0, 5);
  const greeting = new Intl.DateTimeFormat("en", { hour: "numeric", hour12: false }).format(new Date());
  const greetingLabel = Number(greeting) < 12 ? "Good morning" : Number(greeting) < 17 ? "Good afternoon" : "Good evening";

  return (
    <section className="admin-page admin-dashboard">
      <div className="admin-welcome">
        <div>
          <span className="section-eyebrow">YOUR BUSINESS, AT A GLANCE</span>
          <h2>{greetingLabel}, {shop?.ownerName ?? "shop owner"}</h2>
          <p>Here’s what’s happening at {shop?.shopName ?? "your shop"} today.</p>
        </div>
        <div className="admin-welcome-actions">
          <button className="button button-secondary" onClick={() => onNavigate("growth")}><Sparkles size={16} /> Growth workflows</button>
          <button className="button button-secondary" onClick={() => onNavigate("pos")}><ShoppingCart size={16} /> Open checkout</button>
          <button className="button button-primary" onClick={onAddProduct}><Plus size={16} /> Add product</button>
        </div>
      </div>

      <div className="metric-grid four-metrics admin-metrics">
        <MetricCard icon={<Banknote size={19} />} label="Sales today" value={formatMoney(todaySales)} detail={`${todayInvoices.length} completed ${todayInvoices.length === 1 ? "sale" : "sales"}`} tone="green" />
        <MetricCard icon={<Receipt size={19} />} label="Transactions" value={String(todayInvoices.length)} detail="Recorded on this device" tone="blue" />
        <MetricCard icon={<CircleAlert size={19} />} label="Low stock" value={String(lowStockProducts.length)} detail={lowStockProducts.length ? "Products need a restock" : "All shelves look healthy"} tone={lowStockProducts.length ? "amber" : "green"} />
        <MetricCard icon={<Wallet size={19} />} label="Khata outstanding" value={formatMoney(outstandingBalance)} detail={`${customers.filter((customer) => customer.currentBalance > 0).length} customers with a balance`} tone="violet" />
      </div>

      <OwnerWorkflowPulse
        storeId={storeId}
        products={products}
        customers={customers}
        invoices={invoices}
        isOnline={isOnline}
        onNavigate={onNavigate}
      />

      <div className="admin-dashboard-grid">
        <section className="data-card admin-sales-card">
          <div className="data-card-toolbar">
            <div><h3>Sales overview</h3><span>Daily sales for the last seven days</span></div>
            <button className="text-button" onClick={() => onNavigate("reports")}>View reports <ArrowUpRight size={14} /></button>
          </div>
          <div className="admin-sales-chart" role="img" aria-label="Sales totals for the last seven days">
            {lastSevenDays.map(({ date, revenue }) => (
              <div className="admin-sales-day" key={date.toISOString()}>
                <div className="admin-sales-bar-track">
                  <div className={`admin-sales-bar${date.getTime() === todayStart ? " admin-sales-bar-today" : ""}`} style={{ height: `${Math.max(4, (revenue / maxDailySales) * 100)}%` }} title={formatMoney(revenue)} />
                </div>
                <strong>{formatMoney(revenue)}</strong>
                <span>{new Intl.DateTimeFormat("en-IN", { weekday: "short" }).format(date)}</span>
              </div>
            ))}
          </div>
          <div className="admin-chart-footnote"><span><span className="admin-chart-dot" /> Sales captured locally</span><strong>Today · {formatMoney(todaySales)}</strong></div>
        </section>

        <section className="data-card admin-status-card">
          <div className="data-card-toolbar"><div><h3>Store status</h3><span>Your local-first setup</span></div><ShieldCheck size={18} className="admin-status-shield" /></div>
          <div className="admin-status-list">
            <div><span className={`admin-status-dot${isOnline ? " admin-status-dot-online" : ""}`} /><span><strong>{isOnline ? "Internet connected" : "Working offline"}</strong><small>{demoMode ? "Demo data stays on this device" : isOnline ? "Background sync is available" : "Sales are saved safely on this device"}</small></span></div>
            <div><span className="admin-status-symbol"><Activity size={15} /></span><span><strong>{syncLabel}</strong><small>{pendingCount ? `${pendingCount} change${pendingCount === 1 ? "" : "s"} waiting to sync` : "Your latest changes are up to date"}</small></span></div>
            <div><span className="admin-status-symbol"><Users size={15} /></span><span><strong>{activeStaff.length} active team {activeStaff.length === 1 ? "member" : "members"}</strong><small>Owner access protected by a PIN</small></span></div>
          </div>
          <button className="admin-status-link" onClick={() => onNavigate("settings")}>Manage shop settings <ArrowUpRight size={14} /></button>
        </section>

        <section className="data-card admin-recent-card">
          <div className="data-card-toolbar"><div><h3>Recent sales</h3><span>Your latest recorded transactions</span></div><button className="text-button" onClick={() => onNavigate("reports")}>All reports <ArrowUpRight size={14} /></button></div>
          {recentInvoices.length ? (
            <div className="admin-recent-list">
              {recentInvoices.map((invoice) => (
                <div className="admin-recent-row" key={invoice.id}>
                  <span className={`admin-payment-icon admin-payment-${invoice.paymentMode}`}>{invoice.paymentMode === "cash" ? <Banknote size={16} /> : invoice.paymentMode === "upi" ? <QrCode size={16} /> : <Wallet size={16} />}</span>
                  <span className="admin-recent-copy"><strong>{invoice.customerName ?? "Walk-in customer"}</strong><small>{formatDateTime(invoice.createdAt)} · {getPaymentLabel(invoice.paymentMode)}</small></span>
                  <strong className="admin-recent-total">{formatMoney(invoice.totalAmount)}</strong>
                </div>
              ))}
            </div>
          ) : (
            <div className="admin-empty-state"><Receipt size={22} /><strong>No sales recorded yet</strong><span>Completed sales will appear here.</span><button className="text-button" onClick={() => onNavigate("pos")}>Start a sale <ArrowUpRight size={14} /></button></div>
          )}
        </section>

        <section className="data-card admin-attention-card">
          <div className="data-card-toolbar"><div><h3>Needs your attention</h3><span>Keep the counter running smoothly</span></div><button className="text-button" onClick={() => onNavigate("inventory")}>Inventory <ArrowUpRight size={14} /></button></div>
          {lowStockProducts.length ? (
            <div className="admin-low-stock-list">
              {lowStockProducts.slice(0, 4).map((product) => (
                <div className="admin-low-stock-row" key={product.id}>
                  <span className="admin-low-stock-icon"><Package size={15} /></span>
                  <span><strong>{product.name}</strong><small>{product.category}</small></span>
                  <b>{product.stockQty} {product.unit} left</b>
                </div>
              ))}
              {lowStockProducts.length > 4 && <button className="admin-more-link" onClick={() => onNavigate("inventory")}>See {lowStockProducts.length - 4} more low-stock products</button>}
            </div>
          ) : (
            <div className="admin-all-clear"><CheckCircle2 size={19} /><span><strong>Nothing needs attention</strong><small>Your inventory is in good shape.</small></span></div>
          )}
          <div className="admin-quick-actions">
            <button onClick={onAddCustomer}><Plus size={14} /> Add customer</button>
            <button onClick={onAddStaff}><Users size={14} /> Add team member</button>
          </div>
        </section>
      </div>
    </section>
  );
}

function InventoryView({
  products,
  search,
  onSearch,
  onAdd,
  onEdit,
  onRemove,
  onImportCsv,
}: {
  products: Product[];
  search: string;
  onSearch: (search: string) => void;
  onAdd: () => void;
  onEdit: (product: Product) => void;
  onRemove: (product: Product) => void;
  onImportCsv: (file: File) => Promise<void>;
}) {
  const [stockFilter, setStockFilter] = useState<"all" | "low" | "out">("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"name" | "stock" | "price">("name");
  const lowStock = products.filter((product) => product.stockQty <= 5).length;
  const inventoryCost = products.reduce((sum, product) => sum + product.costPrice * product.stockQty, 0);
  const retailValue = products.reduce((sum, product) => sum + product.sellingPrice * product.stockQty, 0);
  const term = search.trim().toLowerCase();
  const categories = Array.from(new Set(products.map((product) => product.category))).sort((a, b) => a.localeCompare(b));
  const visibleProducts = products
    .filter((product) =>
      (!term || `${product.name} ${product.barcode ?? ""} ${product.category}`.toLowerCase().includes(term)) &&
      (categoryFilter === "all" || product.category === categoryFilter) &&
      (stockFilter === "all" || (stockFilter === "low" ? product.stockQty > 0 && product.stockQty <= 5 : product.stockQty <= 0)),
    )
    .sort((a, b) => sortBy === "stock"
      ? a.stockQty - b.stockQty || a.name.localeCompare(b.name)
      : sortBy === "price"
        ? b.sellingPrice - a.sellingPrice || a.name.localeCompare(b.name)
        : a.name.localeCompare(b.name));
  const exportVisibleInventory = () => {
    const rows = [
      ["Product", "Barcode", "Category", "Stock", "Unit", "Selling price", "Cost price", "Margin %", "Stock cost value"],
      ...visibleProducts.map((product) => [
        product.name,
        product.barcode ?? "",
        product.category,
        product.stockQty,
        product.unit,
        product.sellingPrice.toFixed(2),
        product.costPrice.toFixed(2),
        product.sellingPrice > 0 ? Math.round((product.sellingPrice - product.costPrice) / product.sellingPrice * 100) : 0,
        (product.costPrice * product.stockQty).toFixed(2),
      ]),
    ];
    const blob = new Blob([`\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `kokan-pos-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const exportRestockList = () => {
    const rows = [
      ["Product", "Barcode", "Category", "Current stock", "Unit", "Cost price", "Selling price"],
      ...products.filter((product) => product.stockQty <= 5).map((product) => [
        product.name,
        product.barcode ?? "",
        product.category,
        product.stockQty,
        product.unit,
        product.costPrice.toFixed(2),
        product.sellingPrice.toFixed(2),
      ]),
    ];
    if (rows.length === 1) return;
    const blob = new Blob([`\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `kokan-pos-restock-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const downloadImportTemplate = () => {
    const template = "Product,Barcode,Category,Unit,Stock,Selling price,Cost price\r\n";
    const blob = new Blob([template], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "kokan-pos-product-import-template.csv";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="admin-page">
      <div className="page-action-row"><div><span className="section-eyebrow">A LITTLE ORDER GOES A LONG WAY</span><h2>Your stock, at a glance</h2></div><button className="button button-primary" onClick={onAdd}><Plus size={17} /> Add product</button></div>
      <div className="metric-grid three-metrics">
        <MetricCard icon={<Package size={19} />} label="Active products" value={String(products.length)} detail="Across your catalog" tone="green" />
        <MetricCard icon={<CircleAlert size={19} />} label="Running low" value={String(lowStock)} detail={lowStock ? "Worth a quick restock" : "Shelves look healthy"} tone={lowStock ? "amber" : "green"} />
        <MetricCard icon={<Wallet size={19} />} label="Stock at cost" value={formatMoney(inventoryCost)} detail={`Retail value ${formatMoney(retailValue)}`} tone="blue" />
      </div>
      <div className="data-card inventory-card">
        <div className="data-card-toolbar"><div><h3>Product catalog</h3><span>{visibleProducts.length} products · local changes sync in the background</span></div><label className="table-search"><Search size={16} /><input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Search products…" aria-label="Search inventory" /></label></div>
        <div className="inventory-filter-row">
          <label><span>STOCK</span><select value={stockFilter} onChange={(event) => setStockFilter(event.target.value as typeof stockFilter)}><option value="all">All stock</option><option value="low">Low stock</option><option value="out">Out of stock</option></select></label>
          <label><span>CATEGORY</span><select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="all">All categories</option>{categories.map((category) => <option value={category} key={category}>{category}</option>)}</select></label>
          <label><span>SORT BY</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)}><option value="name">Name</option><option value="stock">Lowest stock</option><option value="price">Highest price</option></select></label>
          <button type="button" className="button button-secondary inventory-export-button" onClick={exportVisibleInventory} disabled={!visibleProducts.length}><Download size={14} /> Export visible</button>
          <button type="button" className="button button-secondary inventory-export-button" onClick={exportRestockList} disabled={!lowStock}><Package size={14} /> Export restock list</button>
          <label className="button button-secondary inventory-export-button inventory-import-button"><Upload size={14} /> Import CSV<input type="file" accept=".csv,text/csv" onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void onImportCsv(file);
            event.target.value = "";
          }} /></label>
          <button type="button" className="button button-secondary inventory-export-button" onClick={downloadImportTemplate}>Template</button>
        </div>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>PRODUCT</th><th>CATEGORY</th><th>STOCK</th><th>SELLING PRICE</th><th>COST / MARGIN</th><th>SYNC</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
          {visibleProducts.map((product) => {
            const visual = categoryStyle(product.category);
            const margin = product.sellingPrice > 0 ? Math.round(((product.sellingPrice - product.costPrice) / product.sellingPrice) * 100) : 0;
            return <tr key={product.id}>
              <td><div className="table-product"><span className={`table-product-art product-art-${visual.color}`}>{visual.emoji}</span><span><strong>{product.name}</strong><small>{product.barcode || "No barcode"}</small></span></div></td>
              <td><span className="category-tag">{product.category}</span></td>
              <td><span className={`stock-value ${product.stockQty <= 5 ? "stock-value-low" : ""}`}>{product.stockQty} <small>{product.unit}</small></span></td>
              <td><strong>{formatMoney(product.sellingPrice)}</strong></td>
              <td><span className="cost-margin"><strong>{formatMoney(product.costPrice)}</strong><small>{margin}% margin</small></span></td>
              <td><span className={`sync-status ${product.synced ? "sync-status-done" : "sync-status-pending"}`}><span />{product.synced ? "Synced" : "Queued"}</span></td>
              <td><div className="row-actions"><button className="table-action" onClick={() => onEdit(product)} aria-label={`Edit ${product.name}`} title="Edit product"><Pencil size={15} /></button><button className="table-action table-action-danger" onClick={() => onRemove(product)} aria-label={`Remove ${product.name}`} title="Remove product"><Trash2 size={15} /></button></div></td>
            </tr>;
          })}
          {visibleProducts.length === 0 && <tr><td colSpan={7}><div className="table-empty"><Package size={22} /><strong>No products match</strong><span>Try another search or add a product.</span></div></td></tr>}
        </tbody></table></div>
        <div className="table-bottom-note"><ShieldCheck size={14} /> Inventory edits are written to this device immediately.</div>
      </div>
    </section>
  );
}

function CustomersView({
  customers,
  invoices,
  search,
  onSearch,
  onAdd,
}: {
  customers: Customer[];
  invoices: Invoice[];
  search: string;
  onSearch: (search: string) => void;
  onAdd: () => void;
}) {
  const totalCredit = customers.reduce((sum, customer) => sum + customer.currentBalance, 0);
  const owing = customers.filter((customer) => customer.currentBalance > 0).length;
  const term = search.trim().toLowerCase();
  const visibleCustomers = customers.filter((customer) => `${customer.name} ${customer.phone}`.toLowerCase().includes(term));

  return (
    <section className="admin-page">
      <div className="page-action-row"><div><span className="section-eyebrow">THE PEOPLE WHO MAKE YOUR SHOP</span><h2>Familiar faces, happy hearts.</h2></div><button className="button button-primary" onClick={onAdd}><Plus size={17} /> Add customer</button></div>
      <div className="metric-grid three-metrics">
        <MetricCard icon={<Users size={19} />} label="Your customers" value={String(customers.length)} detail="Saved on this device" tone="green" />
        <MetricCard icon={<Wallet size={19} />} label="Khata outstanding" value={formatMoney(totalCredit)} detail={`${owing} ${owing === 1 ? "customer" : "customers"} with a balance`} tone="amber" />
        <MetricCard icon={<Receipt size={19} />} label="Customer visits" value={String(invoices.filter((invoice) => invoice.customerId).length)} detail="Linked to a customer" tone="blue" />
      </div>
      <div className="data-card customers-card">
        <div className="data-card-toolbar"><div><h3>Customer book</h3><span>Khata balances are updated as soon as a sale is recorded.</span></div><label className="table-search"><Search size={16} /><input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Find a customer…" aria-label="Search customers" /></label></div>
        <div className="customer-list">
          {visibleCustomers.map((customer) => {
            const latest = invoices.find((invoice) => invoice.customerId === customer.id);
            const purchases = invoices.filter((invoice) => invoice.customerId === customer.id).length;
            const phoneDigits = customer.phone.replace(/\D/g, "");
            const whatsappPhone = phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits;
            const reminderMessage = `Namaste ${customer.name}, your Kokan POS khata balance is ${formatMoney(customer.currentBalance)}. Please contact the shop if you have already made this payment.`;
            return <article className="customer-row" key={customer.id}>
              <div className="customer-avatar">{initials(customer.name)}</div>
              <div className="customer-row-name"><strong>{customer.name}</strong><span><Phone size={13} /> {customer.phone}</span></div>
              <div className="customer-visits"><strong>{purchases}</strong><span>{purchases === 1 ? "visit" : "visits"}{latest ? ` · ${formatShortDate(latest.createdAt)}` : " · just joined"}</span></div>
              <div className="customer-balance"><span>KHATA BALANCE</span><strong className={customer.currentBalance > 0 ? "balance-owing" : "balance-clear"}>{formatMoney(customer.currentBalance)}</strong></div>
              <span className={`customer-status ${customer.currentBalance > 0 ? "customer-status-due" : "customer-status-clear"}`}>{customer.currentBalance > 0 ? "To collect" : "All settled"}{customer.currentBalance > 0 && phoneDigits.length >= 10 && <a className="customer-reminder-link" href={`https://wa.me/${whatsappPhone}?text=${encodeURIComponent(reminderMessage)}`} target="_blank" rel="noreferrer">WhatsApp reminder</a>}</span>
            </article>;
          })}
          {visibleCustomers.length === 0 && <div className="table-empty customer-empty"><Users size={23} /><strong>No customers found</strong><span>Add a familiar face to get started.</span></div>}
        </div>
        <div className="table-bottom-note"><Wallet size={14} /> Customer and Khata records stay available offline.</div>
      </div>
    </section>
  );
}

function ReportsView({
  invoices,
  products,
  customers,
  operations,
  onPrint,
}: {
  invoices: Invoice[];
  products: Product[];
  customers: Customer[];
  operations: OperationsRecord[];
  onPrint: () => void;
}) {
  const todayStart = startOfLocalDay();
  const tomorrowStart = todayStart + 24 * 60 * 60 * 1000;
  const todayInvoices = invoices.filter((invoice) => invoice.createdAt >= todayStart && invoice.createdAt < tomorrowStart);
  const todayOperations = operations.filter((operation) => operation.createdAt >= todayStart && operation.createdAt < tomorrowStart);
  const todayReturns = todayOperations.filter((operation) => operation.payload.kind === "return");
  const todayExpenses = todayOperations.filter((operation) => operation.payload.kind === "expense");
  const returnTotalByMode = (mode: PaymentMode) => todayReturns.reduce((sum, operation) =>
    operation.payload.kind === "return" && operation.payload.paymentMode === mode ? sum + operation.payload.amount : sum, 0);
  const expenseTotal = todayExpenses.reduce((sum, operation) =>
    operation.payload.kind === "expense" ? sum + operation.payload.amount : sum, 0);
  const revenue = Math.max(0, todayInvoices.reduce((sum, invoice) => sum + invoice.totalAmount, 0) - todayReturns.reduce((sum, operation) =>
    operation.payload.kind === "return" ? sum + operation.payload.amount : sum, 0));
  const averageTicket = todayInvoices.length ? revenue / todayInvoices.length : 0;
  const grossProfit = todayInvoices.reduce((sum, invoice) => sum + invoice.items.reduce((itemSum, item) => itemSum + (item.unitPrice - item.unitCost) * item.quantity, 0) - invoice.discount, 0);
  const returnedProfit = todayReturns.reduce((sum, operation) => sum + (operation.payload.kind === "return" ? operation.payload.profitReversal : 0), 0);
  const netOperatingEstimate = grossProfit - returnedProfit - expenseTotal;
  const cashTotal = Math.max(0, todayInvoices.filter((invoice) => invoice.paymentMode === "cash").reduce((sum, invoice) => sum + invoice.totalAmount, 0) - returnTotalByMode("cash"));
  const upiTotal = Math.max(0, todayInvoices.filter((invoice) => invoice.paymentMode === "upi").reduce((sum, invoice) => sum + invoice.totalAmount, 0) - returnTotalByMode("upi"));
  const khataTotal = Math.max(0, todayInvoices.filter((invoice) => invoice.paymentMode === "khata").reduce((sum, invoice) => sum + invoice.totalAmount, 0) - returnTotalByMode("khata"));
  const lastCashClose = todayOperations.find((operation) => operation.payload.kind === "cash_close");
  const openingFloat = lastCashClose?.payload.kind === "cash_close" ? lastCashClose.payload.openingFloat : 0;
  const cashExpenses = todayExpenses.reduce((sum, operation) =>
    operation.payload.kind === "expense" && operation.payload.paymentMode === "cash" ? sum + operation.payload.amount : sum, 0);
  const expectedCashDrawer = Math.max(0, openingFloat + cashTotal - cashExpenses);
  const chartDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    const start = date.getTime();
    const end = start + 24 * 60 * 60 * 1000;
    return {
      label: new Intl.DateTimeFormat("en-IN", { weekday: "short" }).format(date),
      dateLabel: formatShortDate(start),
      revenue: Math.max(0,
        invoices.filter((invoice) => invoice.createdAt >= start && invoice.createdAt < end).reduce((sum, invoice) => sum + invoice.totalAmount, 0) -
        operations.filter((operation) => operation.createdAt >= start && operation.createdAt < end && operation.payload.kind === "return")
          .reduce((sum, operation) => sum + (operation.payload.kind === "return" ? operation.payload.amount : 0), 0)),
      today: index === 6,
    };
  });
  const maxChartRevenue = Math.max(1, ...chartDays.map((day) => day.revenue));
  const itemsByName = new Map<string, { name: string; quantity: number; revenue: number }>();
  for (const invoice of todayInvoices) {
    for (const item of invoice.items) {
      const current = itemsByName.get(item.name) ?? { name: item.name, quantity: 0, revenue: 0 };
      current.quantity += item.quantity;
      current.revenue += item.lineTotal;
      itemsByName.set(item.name, current);
    }
  }
  const popularProducts = Array.from(itemsByName.values()).sort((a, b) => b.quantity - a.quantity).slice(0, 4);
  const recentInvoices = invoices.slice(0, 6);
  const netPaymentTotal = cashTotal + upiTotal + khataTotal;
  const cashPercent = netPaymentTotal ? Math.round((cashTotal / netPaymentTotal) * 100) : 0;
  const upiPercent = netPaymentTotal ? Math.round((upiTotal / netPaymentTotal) * 100) : 0;
  const khataPercent = Math.max(0, 100 - cashPercent - upiPercent);
  const totalKhataOutstanding = customers.reduce((sum, customer) => sum + customer.currentBalance, 0);
  const stockValue = products.reduce((sum, product) => sum + product.costPrice * product.stockQty, 0);

  return (
    <section className="admin-page reports-page">
      <div className="page-action-row"><div><span className="section-eyebrow">A GOOD DAY’S WORK</span><h2>Today, in a nutshell.</h2></div><button className="button button-secondary" onClick={onPrint}><Printer size={16} /> Print closing report</button></div>
      <div className="metric-grid four-metrics">
        <MetricCard icon={<TrendingUp size={19} />} label="Net sales today" value={formatMoney(revenue)} detail={`${todayInvoices.length} sales less ${todayReturns.length} returns`} tone="green" />
        <MetricCard icon={<CircleDollarSign size={19} />} label="Net operating est." value={formatMoney(netOperatingEstimate)} detail={`After returns and ${formatMoney(expenseTotal)} recorded expenses`} tone="blue" />
        <MetricCard icon={<Receipt size={19} />} label="Average ticket" value={formatMoney(averageTicket)} detail="Per completed sale" tone="violet" />
        <MetricCard icon={<Wallet size={19} />} label="Khata outstanding" value={formatMoney(totalKhataOutstanding)} detail={`Stock at cost ${formatMoney(stockValue)}`} tone="amber" />
      </div>
      <div className="reports-grid">
        <article className="data-card chart-card">
          <div className="data-card-toolbar chart-toolbar"><div><h3>Sales over the week</h3><span>Daily revenue · INR</span></div><div className="chart-legend"><span /> Revenue</div></div>
          <div className="sales-chart" role="img" aria-label="Bar chart of sales for the last seven days">
            {chartDays.map((day) => <div className="chart-day" key={day.label + day.dateLabel}>
              <div className="chart-bar-space"><div className={`chart-bar ${day.today ? "chart-bar-today" : ""}`} style={{ height: `${Math.max(day.revenue ? 8 : 3, (day.revenue / maxChartRevenue) * 100)}%` }} title={`${day.dateLabel}: ${formatMoney(day.revenue)}`} /></div>
              <span className="chart-day-name">{day.label}</span><small>{day.dateLabel}</small>
            </div>)}
          </div>
          <div className="chart-footer"><span><span className="chart-footer-dot" /> Sales are stored locally and sync in the background</span><span>Today {formatMoney(revenue)}</span></div>
        </article>
        <article className="data-card payments-card">
          <div className="data-card-toolbar"><div><h3>Payment mix</h3><span>How customers paid today</span></div><div className="payment-mix-icon"><SlidersHorizontal size={17} /></div></div>
          <div className="payment-mix-bar"><span className="mix-cash" style={{ width: `${cashPercent}%` }} /><span className="mix-upi" style={{ width: `${upiPercent}%` }} /><span className="mix-khata" style={{ width: `${khataPercent}%` }} /></div>
          <div className="payment-breakdown">
            <PaymentBreakdown color="cash" label="Cash" value={cashTotal} percent={cashPercent} icon={<Banknote size={16} />} />
            <PaymentBreakdown color="upi" label="UPI" value={upiTotal} percent={upiPercent} icon={<QrCode size={16} />} />
            <PaymentBreakdown color="khata" label="Khata" value={khataTotal} percent={khataPercent} icon={<Wallet size={16} />} />
          </div>
          <div className="drawer-total"><span><Banknote size={15} /> Expected cash drawer</span><strong>{formatMoney(expectedCashDrawer)}</strong></div>
        </article>
      </div>
      <div className="reports-grid reports-bottom-grid">
        <article className="data-card popular-card">
          <div className="data-card-toolbar"><div><h3>Popular today</h3><span>Your customers’ favourites</span></div><span className="popular-badge"><Sparkles size={13} /> TODAY</span></div>
          {popularProducts.length ? <div className="popular-list">{popularProducts.map((item, index) => {
            const visual = categoryStyle(products.find((product) => product.name === item.name)?.category ?? "Grocery");
            return <div className="popular-item" key={item.name}><span className={`popular-rank ${index === 0 ? "popular-rank-first" : ""}`}>{String(index + 1).padStart(2, "0")}</span><span className={`popular-art product-art-${visual.color}`}>{visual.emoji}</span><span className="popular-name"><strong>{item.name}</strong><small>{item.quantity} sold</small></span><strong className="popular-revenue">{formatMoney(item.revenue)}</strong></div>;
          })}</div> : <div className="report-empty"><ShoppingBag size={20} /><span>Your first sale today will show up here.</span></div>}
        </article>
        <article className="data-card recent-card">
          <div className="data-card-toolbar"><div><h3>Recent sales</h3><span>Latest tickets from your local till</span></div><span className="local-only-pill"><span /> LOCAL</span></div>
          {recentInvoices.length ? <div className="recent-sales-list">{recentInvoices.map((invoice) => <div className="recent-sale-row" key={invoice.id}><span className={`recent-payment-icon recent-payment-${invoice.paymentMode}`}>{invoice.paymentMode === "cash" ? <Banknote size={15} /> : invoice.paymentMode === "upi" ? <QrCode size={15} /> : <Wallet size={15} />}</span><span className="recent-sale-copy"><strong>{invoice.customerName ?? "Walk-in customer"}</strong><small>{formatDateTime(invoice.createdAt)} · {invoice.items.reduce((sum, item) => sum + item.quantity, 0)} items</small></span><span className="recent-sale-total"><strong>{formatMoney(invoice.totalAmount)}</strong><small>{getPaymentLabel(invoice.paymentMode)}</small></span></div>)}</div> : <div className="report-empty"><Receipt size={20} /><span>Your completed sales will appear here.</span></div>}
        </article>
      </div>
      <div className="closing-note"><div className="closing-note-icon"><CheckCircle2 size={19} /></div><div><strong>That’s your day, neatly wrapped.</strong><span>Closing numbers are calculated from sales saved on this device. Khata is shown separately from collected cash.</span></div><ArrowDownRight size={17} /></div>
    </section>
  );
}

function PaymentBreakdown({ color, label, value, percent, icon }: { color: string; label: string; value: number; percent: number; icon: ReactNode }) {
  return <div className="payment-breakdown-row"><span className={`payment-breakdown-icon payment-breakdown-${color}`}>{icon}</span><span className="payment-breakdown-name"><strong>{label}</strong><small>{percent}% of sales</small></span><strong className="payment-breakdown-value">{formatMoney(value)}</strong></div>;
}

function SettingsView({
  shop,
  flags,
  platformFeatureAccess,
  staff,
  demoMode,
  syncLabel,
  syncError,
  pendingCount,
  simulateOffline,
  onSimulateOfflineChange,
  themeMode,
  language,
  onThemeModeChange,
  onLanguageChange,
  onSaveShop,
  onToggleFeature,
  onAddStaff,
  onChangeOwnerPin,
  onPrintTest,
  printerBusy,
  onSignOut,
}: {
  shop: ShopProfile | null;
  flags: FeatureFlag[];
  platformFeatureAccess: Record<string, boolean>;
  staff: StaffMember[];
  demoMode: boolean;
  syncLabel: string;
  syncError: string | null;
  pendingCount: number;
  simulateOffline: boolean;
  onSimulateOfflineChange: (enabled: boolean) => void;
  themeMode: "light" | "dark" | "high-contrast";
  language: "English" | "Marathi" | "Hindi";
  onThemeModeChange: (mode: "light" | "dark" | "high-contrast") => void;
  onLanguageChange: (language: "English" | "Marathi" | "Hindi") => void;
  onSaveShop: (profile: Omit<ShopProfile, "id" | "updatedAt">) => void;
  onToggleFeature: (flag: FeatureFlag) => void;
  onAddStaff: () => void;
  onChangeOwnerPin: () => void;
  onPrintTest: () => void;
  printerBusy: boolean;
  onSignOut: () => void;
}) {
  const [outboxOpen, setOutboxOpen] = useState(false);
  const [outboxCount, setOutboxCount] = useState(pendingCount);
  const [outboxCountError, setOutboxCountError] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  useEffect(() => {
    const subscription = liveQuery(() => localDb.outbox_queue.count()).subscribe({
      next: (count) => {
        setOutboxCount(count);
        setOutboxCountError(null);
      },
      error: (countError: unknown) => setOutboxCountError(countError instanceof Error ? countError.message : "The sync queue count could not be read."),
    });
    return () => subscription.unsubscribe();
  }, []);
  const downloadEncryptedBackup = async () => {
    const password = window.prompt("Create a backup password (8 characters or more)");
    if (!password || password.length < 8) {
      if (password !== null) window.alert("Use at least 8 characters for the backup password.");
      return;
    }
    setBackupBusy(true);
    try {
      const snapshot = {
        version: 1,
        createdAt: Date.now(),
        shop: await localDb.shop_profile.toArray(),
        products: await localDb.products.toArray(),
        customers: await localDb.customers.toArray(),
        invoices: await localDb.invoices.toArray(),
        operations: await localDb.operations.toArray(),
        staff: await localDb.staff.toArray(),
        shifts: await localDb.staff_shifts.toArray(),
        flags: await localDb.feature_flags.toArray(),
        parkedCarts: await localDb.parked_carts.toArray(),
        activeCart: await localDb.active_cart.toArray(),
      };
      const encoder = new TextEncoder();
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const keyMaterial = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
      const key = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 120000 }, keyMaterial, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
      const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(JSON.stringify(snapshot)));
      const envelope = { format: "kokan-pos-encrypted-backup", version: 1, salt: Array.from(salt), iv: Array.from(iv), cipher: Array.from(new Uint8Array(cipher)) };
      const url = URL.createObjectURL(new Blob([JSON.stringify(envelope)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `kokan-pos-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (backupError) {
      window.alert(backupError instanceof Error ? backupError.message : "The backup could not be created.");
    } finally {
      setBackupBusy(false);
    }
  };
  const restoreEncryptedBackup = async (file: File) => {
    if (!window.confirm("Restore this backup? Existing local records will be overwritten.")) return;
    const password = window.prompt("Enter the backup password");
    if (!password) return;
    setBackupBusy(true);
    try {
      const envelope = JSON.parse(await file.text()) as { format?: string; salt?: number[]; iv?: number[]; cipher?: number[] };
      if (envelope.format !== "kokan-pos-encrypted-backup" || !envelope.salt || !envelope.iv || !envelope.cipher) throw new Error("This is not a supported Kokan POS encrypted backup.");
      const encoder = new TextEncoder();
      const salt = new Uint8Array(envelope.salt);
      const iv = new Uint8Array(envelope.iv);
      const keyMaterial = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
      const key = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 120000 }, keyMaterial, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, new Uint8Array(envelope.cipher));
      const snapshot = JSON.parse(new TextDecoder().decode(clear)) as {
        shop: ShopProfile[]; products: Product[]; customers: Customer[]; invoices: Invoice[];
        operations: OperationsRecord[]; staff: StaffMember[]; shifts: StaffShift[]; flags: FeatureFlag[];
        parkedCarts: ParkedCart[]; activeCart: ActiveCart[];
      };
      await localDb.transaction("rw", [
        localDb.shop_profile, localDb.products, localDb.customers, localDb.invoices, localDb.operations,
        localDb.staff, localDb.staff_shifts, localDb.feature_flags, localDb.parked_carts, localDb.active_cart,
      ], async () => {
        await localDb.shop_profile.clear();
        await localDb.products.clear();
        await localDb.customers.clear();
        await localDb.invoices.clear();
        await localDb.operations.clear();
        await localDb.staff.clear();
        await localDb.staff_shifts.clear();
        await localDb.feature_flags.clear();
        await localDb.parked_carts.clear();
        await localDb.active_cart.clear();
        await localDb.shop_profile.bulkPut(snapshot.shop);
        await localDb.products.bulkPut(snapshot.products);
        await localDb.customers.bulkPut(snapshot.customers);
        await localDb.invoices.bulkPut(snapshot.invoices);
        await localDb.operations.bulkPut(snapshot.operations);
        await localDb.staff.bulkPut(snapshot.staff);
        await localDb.staff_shifts.bulkPut(snapshot.shifts);
        await localDb.feature_flags.bulkPut(snapshot.flags);
        await localDb.parked_carts.bulkPut(snapshot.parkedCarts);
        await localDb.active_cart.bulkPut(snapshot.activeCart);
      });
      window.alert("Encrypted backup restored. Reloading now.");
      window.location.reload();
    } catch (restoreError) {
      window.alert(restoreError instanceof Error ? restoreError.message : "The backup could not be restored.");
    } finally {
      setBackupBusy(false);
    }
  };
  return (
    <section className="admin-page settings-page">
      <div className="settings-welcome"><div className="settings-welcome-icon"><Sparkles size={21} /></div><div><span className="section-eyebrow">YOUR LITTLE CORNER OF THE WORLD</span><h2>Set up just the way you like it.</h2><p>Everything saves locally first, so the shop keeps moving when the internet doesn’t.</p></div><div className="settings-cloud-art"><span>✳</span><span>✿</span><span>☼</span></div></div>
      <div className="settings-grid">
        <div className="settings-column">
          <ShopSettingsForm key={shop?.updatedAt ?? 0} shop={shop} onSave={onSaveShop} />
          <section className="data-card settings-card feature-settings-card">
            <div className="settings-card-heading"><div className="settings-card-icon settings-icon-purple"><SlidersHorizontal size={18} /></div><div><h3>Features for your shop</h3><p>Switch things on or off as your business grows.</p></div></div>
            <div className="feature-list">{flags.map((flag) => {
              const platformEnabled = platformFeatureAccess[flag.key] !== false;
              const enabled = flag.enabled && platformEnabled;
              return <div className="feature-row" key={flag.id}><div className="feature-copy"><strong>{flag.label}</strong><span>{platformEnabled ? flag.description : `${flag.description} Disabled by the platform administrator.`}</span></div><button className={`toggle-switch ${enabled ? "toggle-switch-on" : ""}`} role="switch" aria-checked={enabled} aria-label={`Toggle ${flag.label}`} disabled={!platformEnabled} title={platformEnabled ? undefined : "Disabled by the platform administrator"} onClick={() => onToggleFeature(flag)}><span /></button></div>;
            })}</div>
          </section>
        </div>
        <div className="settings-column">
          <section className="data-card settings-card team-settings-card">
            <div className="settings-card-heading"><div className="settings-card-icon settings-icon-blue"><Users size={18} /></div><div><h3>People at the counter</h3><p>Owner tools are protected by a local PIN.</p></div><button className="text-button" onClick={onAddStaff}><Plus size={15} /> Add person</button></div>
            <div className="team-list">{staff.map((member) => <div className="team-row" key={member.id}><div className={`team-avatar ${member.role === "owner" ? "team-avatar-owner" : ""}`}>{initials(member.name)}</div><div className="team-person"><strong>{member.name}</strong><span>{member.role === "owner" ? "Shop owner" : member.role === "admin" ? "Administrator" : "Cashier"}</span></div><span className={`role-pill role-${member.role}`}>{member.role}</span></div>)}</div>
            <div className="owner-pin-note"><KeyRound size={15} /><span>First-run owner PIN <strong>0427</strong></span><button className="text-button" onClick={onChangeOwnerPin}>Change PIN</button></div>
          </section>
          <section className="data-card settings-card device-settings-card">
            <div className="settings-card-heading"><div className="settings-card-icon settings-icon-orange"><Bluetooth size={18} /></div><div><h3>Counter hardware</h3><p>Connect an ESC/POS Bluetooth receipt printer.</p></div></div>
            <div className="device-connection-card"><div className="printer-illustration"><Printer size={23} /></div><div><strong>Thermal receipt printer</strong><span>58mm / 80mm · Bluetooth LE</span></div><span className="device-ready-dot" /></div>
            <button className="button button-secondary button-full printer-connect-button" onClick={onPrintTest} disabled={printerBusy}>{printerBusy ? <span className="button-spinner" /> : <Bluetooth size={16} />}{printerBusy ? "Connecting…" : "Connect & print a test"}</button>
            <p className="device-note"><CircleHelp size={13} /> Browser Bluetooth requires a secure connection and a supported printer.</p>
          </section>
          <section className="offline-ready-card"><div className="offline-ready-icon"><WifiOff size={18} /></div><div><strong>Offline-ready by design</strong><span>Catalog, checkout and cart are stored in this browser.</span><small>{syncError ?? `${syncLabel}${pendingCount > 0 ? ` · ${pendingCount} change${pendingCount === 1 ? "" : "s"} waiting` : ""}`}</small></div><CheckCircle2 size={17} className="offline-ready-check" /></section>
          <section className="data-card settings-card">
            <div className="settings-card-heading"><div className="settings-card-icon settings-icon-purple"><SlidersHorizontal size={18} /></div><div><h3>Display & language</h3><p>Choose a counter theme and interface language.</p></div></div>
            <div className="form-two-columns">
              <label className="form-label">THEME<select className="form-input" value={themeMode} onChange={(event) => onThemeModeChange(event.target.value as "light" | "dark" | "high-contrast")}><option value="light">Standard light</option><option value="dark">Dark mode</option><option value="high-contrast">High contrast</option></select></label>
              <label className="form-label">LANGUAGE<select className="form-input" value={language} onChange={(event) => onLanguageChange(event.target.value as "English" | "Marathi" | "Hindi")}><option>English</option><option>Marathi</option><option>Hindi</option></select></label>
            </div>
          </section>
          <section className="data-card settings-card">
            <div className="settings-card-heading"><div className="settings-card-icon settings-icon-green"><ShieldCheck size={18} /></div><div><h3>Encrypted backup & restore</h3><p>Protect a full local snapshot with a password.</p></div></div>
            <div className="backup-actions"><button className="button button-secondary" type="button" onClick={() => void downloadEncryptedBackup()} disabled={backupBusy}><Download size={15} /> {backupBusy ? "Working…" : "Download backup"}</button><label className="button button-secondary"><Upload size={15} /> Restore backup<input type="file" accept=".json,application/json" onChange={(event) => { const file = event.target.files?.[0]; if (file) void restoreEncryptedBackup(file); event.target.value = ""; }} disabled={backupBusy} /></label></div>
          </section>
          <section className="data-card settings-card outbox-settings-card">
            <div className="settings-card-heading"><div className="settings-card-icon settings-icon-purple"><WifiOff size={18} /></div><div><h3>Offline & sync</h3><p>Inspect queued changes and test recovery behavior on this device.</p></div></div>
            <div className="outbox-settings-actions"><button className="button button-secondary" type="button" onClick={() => setOutboxOpen(true)}><ClipboardList size={15} /> View sync queue <span className="outbox-count">{outboxCountError ? "!" : outboxCount}</span></button><button className={`toggle-switch ${simulateOffline ? "toggle-switch-on" : ""}`} type="button" role="switch" aria-checked={simulateOffline} aria-label="Simulate offline" onClick={() => onSimulateOfflineChange(!simulateOffline)}><span /></button></div>
            {outboxCountError && <p className="device-note" role="alert">{outboxCountError}</p>}
            <p className="device-note"><CircleHelp size={13} /><span>{demoMode ? "Demo records stay on this device and are never sent to the cloud." : simulateOffline ? "Sync is paused for this tab; queued changes remain safe on this device." : "Simulation affects app sync only; your device's network connection is unchanged."}</span></p>
          </section>
        </div>
      </div>
      <div className="settings-footer-note"><ShieldCheck size={14} /><span>PINs are stored as one-way hashes on this device. Cloud sync only runs when a connection is available.</span><button className="text-button" onClick={onSignOut}>Sign out of this shop</button></div>
      <OutboxQueueModal open={outboxOpen} demoMode={demoMode} onClose={() => setOutboxOpen(false)} />
    </section>
  );
}

function OutboxQueueModal({ open, demoMode, onClose }: { open: boolean; demoMode: boolean; onClose: () => void }) {
  const [items, setItems] = useState<OutboxMutation[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const subscription = liveQuery(() => localDb.outbox_queue.orderBy("timestamp").reverse().toArray()).subscribe({
      next: (queue) => {
        setItems(queue);
        setError(null);
      },
      error: (queueError: unknown) => setError(queueError instanceof Error ? queueError.message : "The sync queue could not be read."),
    });
    return () => subscription.unsubscribe();
  }, [open]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal-card outbox-modal" role="dialog" aria-modal="true" aria-labelledby="outbox-title">
        <div className="modal-heading"><div><span className="eyebrow">OFFLINE & SYNC</span><h2 id="outbox-title">Queued changes</h2></div><button className="icon-button" onClick={onClose} aria-label="Close sync queue"><X size={18} /></button></div>
        <p>Changes stay on this device until the connected shop can sync them. Payload sizes are estimates in UTF-8 bytes.</p>
        {error && <div className="access-alert access-alert-error" role="alert">{error}</div>}
        {!error && items.length === 0 ? <div className="empty-state"><CheckCircle2 size={20} /><strong>Queue is clear</strong><span>There are no pending changes on this device.</span></div> : (
          <div className="outbox-queue-list">
            {items.map((item) => {
              const sizeLabel = getPayloadSizeLabel(item.payload);
              return <article className="outbox-queue-row" key={item.id}>
                <div><strong>{item.actionType.replaceAll("_", " ")}</strong><span>{formatDateTime(item.timestamp)}</span></div>
                <span>{sizeLabel}</span>
                <small className={item.retryCount > 0 ? "outbox-retry-warning" : ""}>{demoMode ? "Demo local only" : item.retryCount > 0 ? `Retry ${item.retryCount}` : "Waiting to sync"}</small>
              </article>;
            })}
          </div>
        )}
        <div className="modal-actions"><button className="button button-secondary" type="button" onClick={onClose}>Close</button></div>
      </section>
    </div>
  );
}

function getPayloadSizeLabel(payload: unknown): string {
  try {
    return `${new TextEncoder().encode(JSON.stringify(payload) ?? "null").byteLength} B`;
  } catch {
    return "Unavailable";
  }
}

function ShopSettingsForm({ shop, onSave }: { shop: ShopProfile | null; onSave: (profile: Omit<ShopProfile, "id" | "updatedAt">) => void }) {
  const [draft, setDraft] = useState({
    shopName: shop?.shopName ?? "",
    ownerName: shop?.ownerName ?? "",
    area: shop?.area ?? "",
    phone: shop?.phone ?? "",
    upiId: shop?.upiId ?? "",
  });
  const savedAt = shop?.updatedAt ?? null;
  const update = (key: keyof typeof draft, value: string) => setDraft((current) => ({ ...current, [key]: value }));
  return (
    <form className="data-card settings-card shop-settings-card" onSubmit={(event) => { event.preventDefault(); onSave(draft); }}>
      <div className="settings-card-heading"><div className="settings-card-icon settings-icon-green"><Store size={18} /></div><div><h3>About your shop</h3><p>These details appear on your receipts.</p></div></div>
      <label className="form-label">SHOP NAME<input className="form-input" value={draft.shopName} onChange={(event) => update("shopName", event.target.value)} required /></label>
      <div className="form-two-columns"><label className="form-label">OWNER NAME<input className="form-input" value={draft.ownerName} onChange={(event) => update("ownerName", event.target.value)} required /></label><label className="form-label">PHONE<input className="form-input" value={draft.phone} onChange={(event) => update("phone", event.target.value)} /></label></div>
      <label className="form-label">AREA / ADDRESS<input className="form-input" value={draft.area} onChange={(event) => update("area", event.target.value)} /></label>
      <label className="form-label">UPI ID <span className="label-help">used to create payment QR codes</span><input className="form-input" value={draft.upiId} onChange={(event) => update("upiId", event.target.value)} placeholder="yourname@bank" /></label>
      <div className="settings-save-row"><span>{savedAt ? "Saved on this device" : "Ready to set up"}</span><button className="button button-primary" type="submit"><Check size={15} /> Save details</button></div>
    </form>
  );
}

function MetricCard({ icon, label, value, detail, tone }: { icon: ReactNode; label: string; value: string; detail: string; tone: string }) {
  return <article className="metric-card"><div className={`metric-icon metric-icon-${tone}`}>{icon}</div><span className="metric-label">{label}</span><strong className="metric-value">{value}</strong><span className="metric-detail">{detail}</span></article>;
}

function ProductEditorModal({ product, initialName, onClose, onSave }: { product: Product | null; initialName: string; onClose: () => void; onSave: (draft: ProductDraft) => void }) {
  const [draft, setDraft] = useState<ProductDraft>({
    name: product?.name ?? initialName,
    barcode: product?.barcode ?? "",
    category: product?.category ?? "Grocery",
    unit: product?.unit ?? "pack",
    sellingPrice: product ? String(product.sellingPrice) : "",
    costPrice: product ? String(product.costPrice) : "",
    stockQty: product ? String(product.stockQty) : "",
  });
  const update = (key: keyof ProductDraft, value: string) => setDraft((current) => ({ ...current, [key]: value }));
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal-card editor-modal" role="dialog" aria-modal="true" aria-labelledby="product-modal-title">
        <div className="modal-heading"><div><span className="eyebrow">{product ? "UPDATE YOUR CATALOG" : "GROW YOUR CATALOG"}</span><h2 id="product-modal-title">{product ? "Edit product" : "Add a product"}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <form className="editor-form" onSubmit={(event) => { event.preventDefault(); onSave(draft); }}>
          <label className="form-label">PRODUCT NAME<input className="form-input" value={draft.name} onChange={(event) => update("name", event.target.value)} placeholder="e.g. Alphonso mangoes · 1 kg" required autoFocus /></label>
          <div className="form-two-columns"><label className="form-label">CATEGORY<select className="form-input form-select" value={draft.category} onChange={(event) => update("category", event.target.value)}>{["Grocery", "Dairy", "Snacks", "Beverages", "Bakery", "Household", "Other"].map((category) => <option key={category}>{category}</option>)}</select></label><label className="form-label">UNIT<input className="form-input" value={draft.unit} onChange={(event) => update("unit", event.target.value)} placeholder="pack, kg, piece…" required /></label></div>
          <label className="form-label">BARCODE <span className="label-help">optional · scan it at checkout</span><input className="form-input" value={draft.barcode} onChange={(event) => update("barcode", event.target.value)} placeholder="Scan or enter barcode" /></label>
          <div className="form-two-columns"><label className="form-label">SELLING PRICE<input className="form-input" type="number" min="0" step="0.01" value={draft.sellingPrice} onChange={(event) => update("sellingPrice", event.target.value)} placeholder="0.00" required /></label><label className="form-label">COST PRICE<input className="form-input" type="number" min="0" step="0.01" value={draft.costPrice} onChange={(event) => update("costPrice", event.target.value)} placeholder="0.00" required /></label></div>
          <label className="form-label">CURRENT STOCK<input className="form-input" type="number" min="0" step="1" value={draft.stockQty} onChange={(event) => update("stockQty", event.target.value)} placeholder="0" required /></label>
          <div className="modal-action-row"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary"><Check size={16} /> {product ? "Save changes" : "Add to catalog"}</button></div>
        </form>
      </section>
    </div>
  );
}

function CustomerEditorModal({ onClose, onSave }: { onClose: () => void; onSave: (draft: CustomerDraft) => void }) {
  const [draft, setDraft] = useState<CustomerDraft>({ name: "", phone: "" });
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal-card editor-modal customer-editor-modal" role="dialog" aria-modal="true" aria-labelledby="customer-modal-title">
        <div className="modal-heading"><div><span className="eyebrow">A NEW FAMILIAR FACE</span><h2 id="customer-modal-title">Add a customer</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <form className="editor-form" onSubmit={(event) => { event.preventDefault(); onSave(draft); }}>
          <label className="form-label">FULL NAME<input className="form-input" value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} required autoFocus placeholder="e.g. Meera Joshi" /></label>
          <label className="form-label">PHONE NUMBER<input className="form-input" type="tel" value={draft.phone} onChange={(event) => setDraft((current) => ({ ...current, phone: event.target.value }))} placeholder="+91" /></label>
          <p className="customer-modal-note"><Wallet size={15} /> They’ll start with a clear Khata balance. You can add a sale to their ledger at checkout.</p>
          <div className="modal-action-row"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary"><Plus size={16} /> Add customer</button></div>
        </form>
      </section>
    </div>
  );
}

function StaffEditorModal({ onClose, onSave }: { onClose: () => void; onSave: (draft: StaffDraft) => void }) {
  const [draft, setDraft] = useState<StaffDraft>({ name: "", role: "cashier", pin: "", hourlyRate: "" });
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal-card editor-modal" role="dialog" aria-modal="true" aria-labelledby="staff-modal-title">
        <div className="modal-heading"><div><span className="eyebrow">A FEW EXTRA HANDS</span><h2 id="staff-modal-title">Add a team member</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <form className="editor-form" onSubmit={(event) => { event.preventDefault(); onSave(draft); }}>
          <label className="form-label">NAME<input className="form-input" value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} required autoFocus placeholder="Team member’s name" /></label>
          <label className="form-label">ROLE<select className="form-input form-select" value={draft.role} onChange={(event) => setDraft((current) => ({ ...current, role: event.target.value as StaffDraft["role"] }))}><option value="cashier">Cashier · checkout only</option><option value="admin">Administrator · owner tools</option></select></label>
          <label className="form-label">PERSONAL PIN<input className="form-input pin-field" type="password" inputMode="numeric" minLength={4} maxLength={8} value={draft.pin} onChange={(event) => setDraft((current) => ({ ...current, pin: event.target.value.replace(/\D/g, "") }))} required placeholder="4–8 digits" /></label>
          <label className="form-label">HOURLY RATE (₹)<input className="form-input" type="number" min="0" step="0.01" value={draft.hourlyRate} onChange={(event) => setDraft((current) => ({ ...current, hourlyRate: event.target.value }))} required placeholder="e.g. 100" /></label>
          <p className="customer-modal-note"><ShieldCheck size={15} /> PINs are one-way hashed on this device. The hourly rate is used for estimated gross pay only.</p>
          <div className="modal-action-row"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={draft.pin.length < 4}><Plus size={16} /> Add to team</button></div>
        </form>
      </section>
    </div>
  );
}
