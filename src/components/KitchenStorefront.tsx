import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Heart,
  MapPin,
  Plus,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import type { CustomerProfile, Kitchen, MenuItem, OrderRecord, SavedAddress } from '../types.ts';
import { ImageWithFallback } from './ImageWithFallback.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';

const ALL_ALLERGENS = ['Peanuts', 'Tree Nuts', 'Dairy', 'Gluten', 'Shellfish', 'Soy', 'Sesame'];

interface KitchenStorefrontProps {
  kitchens: Kitchen[];
  profile: CustomerProfile;
  addresses: SavedAddress[];
  favoriteKitchenIds: number[];
  activeCartKitchenId: number | null;
  latestPlacedOrder?: OrderRecord | null;
  theme: 'light' | 'dark';
  onThemeChange: (theme: 'light' | 'dark') => void;
  onSaveProfile: (payload: {
    fullName: string;
    phone: string;
    allergies: string[];
    strictGuardrail: boolean;
    dietaryPreference: string;
  }) => Promise<void>;
  onAddAddress: (payload: {
    label: string;
    recipientName: string;
    streetLine: string;
    locality: string;
    pinCode: string;
    landmark: string;
    isDefault: boolean;
  }) => Promise<void>;
  onSetDefaultAddress: (id: number) => Promise<void>;
  onDeleteAddress: (id: number) => Promise<void>;
  onToggleFavorite: (kitchenId: number) => Promise<void>;
  onAddToCart: (kitchen: Kitchen, item: MenuItem) => void;
  onStartGroupOrderForKitchen: (kitchenId: number) => void;
  onOpenPlacedOrder?: (orderId: number) => void;
}

export function KitchenStorefront({
  kitchens,
  profile,
  addresses,
  favoriteKitchenIds,
  activeCartKitchenId,
  latestPlacedOrder,
  theme,
  onThemeChange,
  onSaveProfile,
  onAddAddress,
  onSetDefaultAddress,
  onDeleteAddress,
  onToggleFavorite,
  onAddToCart,
  onStartGroupOrderForKitchen,
  onOpenPlacedOrder,
}: KitchenStorefrontProps) {
  const [selectedLocality, setSelectedLocality] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedKitchenId, setSelectedKitchenId] = useState<number>(kitchens[0]?.id ?? 1);
  const [hideAllergenDishes, setHideAllergenDishes] = useState(false);
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [showProfilePanel, setShowProfilePanel] = useState(false);

  const [fullName, setFullName] = useState(profile.fullName);
  const [phone, setPhone] = useState(profile.phone);
  const [allergies, setAllergies] = useState<string[]>(profile.allergies);
  const [strictGuardrail, setStrictGuardrail] = useState(profile.strictGuardrail);
  const [dietaryPreference, setDietaryPreference] = useState(profile.dietaryPreference);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  useEffect(() => {
    setFullName(profile.fullName);
    setPhone(profile.phone);
    setAllergies(profile.allergies);
    setStrictGuardrail(profile.strictGuardrail);
    setDietaryPreference(profile.dietaryPreference);
  }, [profile]);

  const [addrLabel, setAddrLabel] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrLocality, setAddrLocality] = useState('Indiranagar');
  const [addrPin, setAddrPin] = useState('560038');
  const [addrLandmark, setAddrLandmark] = useState('');
  const [addrError, setAddrError] = useState<string | null>(null);

  const localities = ['All', ...Array.from(new Set(kitchens.map((k) => k.locality)))];

  const filteredKitchens = kitchens.filter((k) => {
    if (selectedLocality !== 'All' && k.locality !== selectedLocality) return false;
    if (showSavedOnly && !favoriteKitchenIds.includes(k.id)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchKitchen =
        k.name.toLowerCase().includes(q) ||
        k.cuisine.toLowerCase().includes(q) ||
        k.locality.toLowerCase().includes(q);
      const matchDish = k.menuItems.some((m) => m.name.toLowerCase().includes(q));
      return matchKitchen || matchDish;
    }
    return true;
  });

  const activeKitchen =
    kitchens.find((k) => k.id === selectedKitchenId) ?? filteredKitchens[0] ?? kitchens[0] ?? null;

  const activeUserAllergies = new Set(profile.allergies.map((a) => a.toLowerCase()));

  const toggleAllergen = (allergen: string) => {
    setAllergies((prev) =>
      prev.includes(allergen) ? prev.filter((a) => a !== allergen) : [...prev, allergen]
    );
  };

  const handleSaveAllergyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileSaving(true);
    setProfileNotice(null);
    try {
      await onSaveProfile({
        fullName,
        phone,
        allergies,
        strictGuardrail,
        dietaryPreference,
      });
      setProfileNotice('Allergy guardrail profile saved.');
    } catch (err) {
      setProfileNotice(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleCreateAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddrError(null);
    try {
      await onAddAddress({
        label: addrLabel,
        recipientName: profile.fullName,
        streetLine: addrStreet,
        locality: addrLocality,
        pinCode: addrPin,
        landmark: addrLandmark,
        isDefault: addresses.length === 0,
      });
      setAddrLabel('');
      setAddrStreet('');
      setAddrLandmark('');
    } catch (err) {
      setAddrError(err instanceof Error ? err.message : 'Unable to add address.');
    }
  };

  const quickToggleAllergenAndSave = async (allergen: string) => {
    const next = profile.allergies.includes(allergen)
      ? profile.allergies.filter((a) => a !== allergen)
      : [...profile.allergies, allergen];
    setAllergies(next);
    await onSaveProfile({
      fullName: profile.fullName,
      phone: profile.phone,
      allergies: next,
      strictGuardrail: profile.strictGuardrail,
      dietaryPreference: profile.dietaryPreference,
    });
  };

  const scrollToMenu = (kitchenId: number) => {
    setSelectedKitchenId(kitchenId);
    const el = document.getElementById('kitchen-menu-explorer');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="space-y-16">
      {/* Section 1: Workspace Bar & Split Editorial Hero */}
      <section className="max-w-[1360px] mx-auto px-6 pt-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#61605A] dark:text-[#A4A29A]">
            <MapPin className="w-3.5 h-3.5 text-[#C84B16] dark:text-[#E96832]" />
            <span>
              Delivering to{' '}
              <strong className="font-semibold text-[#141412] dark:text-[#F3F2EC]">
                {addresses.find((a) => a.isDefault)?.locality ?? 'Bengaluru'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>Allergy Guardrails Enabled</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => activeKitchen && onStartGroupOrderForKitchen(activeKitchen.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#52524E] dark:text-[#B8B6AE] bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-md hover:border-[#C84B16] dark:hover:border-[#E96832] hover:text-[#141412] dark:hover:text-[#F3F2EC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-[#C84B16] dark:text-[#E96832]" />
              <span>Group Split</span>
            </button>
            <ThemeToggle theme={theme} onChange={onThemeChange} />
          </div>
        </div>

        {latestPlacedOrder && onOpenPlacedOrder && (
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 rounded-xl bg-white dark:bg-[#151513] border border-[#C84B16]/40 dark:border-[#E96832]/40">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="font-mono font-semibold text-[#C84B16] dark:text-[#E96832]">
                {latestPlacedOrder.orderCode}
              </span>
              <span className="font-medium text-[#141412] dark:text-[#F3F2EC]">
                Order placed with {latestPlacedOrder.kitchenName}
              </span>
              <span aria-hidden="true" className="text-[#61605A] dark:text-[#A4A29A]">
                ·
              </span>
              <span className="capitalize text-[#52524E] dark:text-[#B8B6AE]">
                {latestPlacedOrder.status.replace(/_/g, ' ')}
              </span>
              <span aria-hidden="true" className="text-[#61605A] dark:text-[#A4A29A]">
                ·
              </span>
              <span className="font-mono tabular-nums text-[#61605A] dark:text-[#A4A29A]">
                PIN {latestPlacedOrder.deliveryPin}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenPlacedOrder(latestPlacedOrder.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded-md hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Track Order</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-0 items-stretch border border-[#E4E2DA] dark:border-[#272623] rounded-2xl bg-white dark:bg-[#151513] overflow-hidden shadow-sm"
        >
          <div className="lg:col-span-6 p-8 lg:p-12 flex flex-col justify-between space-y-8">
            <div className="space-y-5">
              <p className="text-xs font-medium tracking-wide text-[#61605A] dark:text-[#A4A29A]">
                Bengaluru Culinary Collective · Allergen Isolation · Group Split
              </p>
              <h1 className="font-display text-4xl lg:text-[48px] leading-[1.1] font-semibold text-[#141412] dark:text-[#F3F2EC] text-balance">
                Bengaluru artisan kitchens,{' '}
                <em className="italic font-medium text-[#C84B16] dark:text-[#E96832]">
                  crafted with allergy precision.
                </em>
              </h1>
              <p className="text-base leading-relaxed text-[#52524E] dark:text-[#B8B6AE] max-w-xl">
                From Indiranagar clay-pot dum biryanis to Jayanagar cast-iron ghee dosas and coastal
                appams—every kitchen declares full allergens and packs to your verified Bengaluru PIN.
              </p>
            </div>

            <div className="space-y-4 pt-5 border-t border-[#E4E2DA] dark:border-[#272623]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#141412] dark:text-[#F3F2EC] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#C84B16] dark:text-[#E96832]" />
                  <span>Active Allergy Guardrail ({profile.allergies.length} active)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowProfilePanel(!showProfilePanel)}
                  className="text-xs font-semibold text-[#C84B16] dark:text-[#E96832] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {showProfilePanel ? 'Hide Profile & Addresses' : 'Edit Profile & Addresses'}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {ALL_ALLERGENS.map((allergen) => {
                  const active = profile.allergies.includes(allergen);
                  return (
                    <button
                      key={allergen}
                      type="button"
                      onClick={() => quickToggleAllergenAndSave(allergen)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#141412] dark:bg-[#F3F2EC] text-white dark:text-[#141412] border-[#141412] dark:border-[#F3F2EC]'
                          : 'bg-[#F6F5F0] dark:bg-[#1E1D1B] text-[#52524E] dark:text-[#B8B6AE] border-[#DFDDD4] dark:border-[#2C2B27] hover:border-[#141412] dark:hover:border-[#F3F2EC]'
                      }`}
                    >
                      {active ? `Avoiding ${allergen}` : allergen}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href="#kitchen-directory"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded-md hover:bg-[#AA3E11] dark:hover:bg-[#D15824] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Browse Kitchens</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={() => setShowProfilePanel(!showProfilePanel)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#141412] dark:text-[#F3F2EC] bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md hover:bg-[#ECEAE2] dark:hover:bg-[#272623] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Allergy &amp; Address Settings</span>
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 relative min-h-[360px] lg:min-h-[520px] bg-[#ECEAE2] dark:bg-[#1E1D1B]">
            <ImageWithFallback
              src="/src/assets/images/hero_bengaluru_feast_1796207867965.jpg"
              alt="Bengaluru artisan dosa, saffron biryani, and brass davara filter coffee spread"
              title="Savora Bengaluru Culinary Table"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent pointer-events-none" />
            <div className="absolute bottom-0 left-0 right-0 p-6 lg:p-8 text-white flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs text-white/80">
                  Indiranagar · Jayanagar · Koramangala · Malleshwaram
                </p>
                <p className="font-display text-xl font-semibold">
                  Small-batch culinary dispatch across Bengaluru
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs text-white/90 shrink-0">
                Free courier ≥ ₹600
              </span>
            </div>
          </div>
        </motion.div>

        {/* 4-Column Capability Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
            <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Partner Kitchens</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#141412] dark:text-[#F3F2EC] mt-1">
              {kitchens.length} Active
            </p>
            <p className="text-xs text-[#52524E] dark:text-[#9E9C93] mt-1">
              Across 5 Bengaluru PIN zones
            </p>
          </div>
          <div className="p-5 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
            <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Allergy Guardrail</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#141412] dark:text-[#F3F2EC] mt-1">
              {profile.strictGuardrail ? 'Strict Lock' : 'Advisory'}
            </p>
            <p className="text-xs text-[#52524E] dark:text-[#9E9C93] mt-1 truncate">
              {profile.allergies.length > 0 ? profile.allergies.join(', ') : 'No allergens flagged'}
            </p>
          </div>
          <div className="p-5 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
            <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Saved Addresses</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#141412] dark:text-[#F3F2EC] mt-1">
              {addresses.length} Locations
            </p>
            <p className="text-xs text-[#52524E] dark:text-[#9E9C93] mt-1 truncate">
              Default: {addresses.find((a) => a.isDefault)?.locality ?? 'Add address'}
            </p>
          </div>
          <div className="p-5 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-xl">
            <p className="text-xs text-[#61605A] dark:text-[#A4A29A]">Delivery Promise</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#141412] dark:text-[#F3F2EC] mt-1">
              Free ≥ ₹600
            </p>
            <p className="text-xs text-[#52524E] dark:text-[#9E9C93] mt-1">
              4-digit handover PIN verification
            </p>
          </div>
        </div>
      </section>

      {/* Expandable Customer Profile & Saved Bengaluru Addresses */}
      {showProfilePanel && (
        <section className="max-w-[1360px] mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 lg:p-8 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl">
            <form onSubmit={handleSaveAllergyProfile} className="lg:col-span-6 space-y-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
                  Customer &amp; Allergy Guardrail Profile
                </h2>
                <p className="text-xs text-[#61605A] dark:text-[#A4A29A] mt-0.5">
                  Persisted in backend storage and enforced automatically at checkout.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#52524E] dark:text-[#B8B6AE] mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52524E] dark:text-[#B8B6AE] mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#52524E] dark:text-[#B8B6AE] mb-1.5">
                  Allergens to Flag &amp; Guard Against
                </label>
                <div className="flex flex-wrap gap-2">
                  {ALL_ALLERGENS.map((item) => {
                    const checked = allergies.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleAllergen(item)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                          checked
                            ? 'bg-[#C84B16] dark:bg-[#E96832] text-white border-[#C84B16] dark:border-[#E96832]'
                            : 'bg-white dark:bg-[#1E1D1B] text-[#52524E] dark:text-[#B8B6AE] border-[#DFDDD4] dark:border-[#2C2B27]'
                        }`}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs text-[#141412] dark:text-[#F3F2EC] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={strictGuardrail}
                    onChange={(e) => setStrictGuardrail(e.target.checked)}
                    className="rounded border-[#DFDDD4] text-[#C84B16]"
                  />
                  <span>Require explicit confirmation when a dish contains my allergens</span>
                </label>
                <select
                  value={dietaryPreference}
                  onChange={(e) => setDietaryPreference(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                >
                  <option>No preference</option>
                  <option>Pure Veg</option>
                  <option>Vegan</option>
                  <option>Jain Option</option>
                </select>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={profileSaving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#141412] dark:bg-[#F3F2EC] dark:text-[#141412] rounded-md hover:opacity-90 cursor-pointer"
                >
                  {profileSaving ? 'Saving...' : 'Save Guardrail Profile'}
                </button>
                {profileNotice && (
                  <span className="text-xs text-[#15803D] dark:text-[#4ADE80]">{profileNotice}</span>
                )}
              </div>
            </form>

            <div className="lg:col-span-6 space-y-4 lg:border-l lg:border-[#E4E2DA] lg:dark:border-[#272623] lg:pl-6">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
                  Saved Bengaluru Addresses
                </h3>
                <p className="text-xs text-[#61605A] dark:text-[#A4A29A] mt-0.5">
                  Verified 560xxx PIN delivery zones across Bengaluru.
                </p>
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {addresses.map((addr) => (
                  <div
                    key={addr.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-lg border border-[#E4E2DA] dark:border-[#272623] bg-[#F6F5F0] dark:bg-[#1E1D1B]"
                  >
                    <div className="text-xs min-w-0">
                      <p className="font-semibold text-[#141412] dark:text-[#F3F2EC]">
                        {addr.label} · <span className="font-mono">PIN {addr.pinCode}</span>
                        {addr.isDefault && (
                          <span className="ml-2 text-[#15803D] dark:text-[#4ADE80]">Default</span>
                        )}
                      </p>
                      <p className="text-[#52524E] dark:text-[#A4A29A] truncate">
                        {addr.streetLine}, {addr.locality}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {!addr.isDefault && (
                        <button
                          type="button"
                          onClick={() => onSetDefaultAddress(addr.id)}
                          className="text-xs font-medium text-[#141412] dark:text-[#F3F2EC] hover:underline cursor-pointer"
                        >
                          Set Default
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteAddress(addr.id)}
                        className="p-1.5 text-[#61605A] dark:text-[#A4A29A] hover:text-[#DC2626] cursor-pointer"
                        aria-label={`Delete ${addr.label}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <form
                onSubmit={handleCreateAddress}
                className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#E4E2DA] dark:border-[#272623]"
              >
                <input
                  type="text"
                  required
                  value={addrLabel}
                  onChange={(e) => setAddrLabel(e.target.value)}
                  placeholder="Label (e.g. Home)"
                  className="px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                />
                <input
                  type="text"
                  required
                  value={addrPin}
                  onChange={(e) => setAddrPin(e.target.value)}
                  placeholder="PIN (560038)"
                  className="px-3 py-2 text-xs font-mono bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                />
                <input
                  type="text"
                  required
                  value={addrStreet}
                  onChange={(e) => setAddrStreet(e.target.value)}
                  placeholder="Street address"
                  className="col-span-2 px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                />
                <select
                  value={addrLocality}
                  onChange={(e) => setAddrLocality(e.target.value)}
                  className="px-3 py-2 text-xs bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md text-[#141412] dark:text-[#F3F2EC]"
                >
                  <option>Indiranagar</option>
                  <option>Koramangala</option>
                  <option>Jayanagar</option>
                  <option>HSR Layout</option>
                  <option>Malleshwaram</option>
                  <option>MG Road</option>
                </select>
                <button
                  type="submit"
                  className="px-3 py-2 text-xs font-semibold text-white bg-[#C84B16] dark:bg-[#E96832] rounded-md hover:opacity-90 cursor-pointer"
                >
                  Add Bengaluru Address
                </button>
                {addrError && (
                  <p className="col-span-2 text-xs text-[#DC2626] dark:text-[#F87171]">{addrError}</p>
                )}
              </form>
            </div>
          </div>
        </section>
      )}

      {/* Section 2: Curated Kitchens Gallery */}
      <section id="kitchen-directory" className="max-w-[1360px] mx-auto px-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E4E2DA] dark:border-[#272623] pb-5">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
              Curated Bengaluru Kitchens
            </h2>
            <p className="text-sm text-[#52524E] dark:text-[#A4A29A] mt-1">
              Select any kitchen to open its tasting menu with real-time allergen checks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#61605A] dark:text-[#A4A29A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search kitchens or dishes..."
                className="pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#151513] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md w-64 text-[#141412] dark:text-[#F3F2EC] focus:outline-none focus:border-[#141412] dark:focus:border-[#F3F2EC]"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowSavedOnly(!showSavedOnly)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showSavedOnly
                  ? 'bg-[#141412] dark:bg-[#F3F2EC] text-white dark:text-[#141412] border-[#141412] dark:border-[#F3F2EC]'
                  : 'bg-white dark:bg-[#151513] text-[#52524E] dark:text-[#B8B6AE] border-[#DFDDD4] dark:border-[#2C2B27] hover:border-[#141412] dark:hover:border-[#F3F2EC]'
              }`}
            >
              <Heart className="w-3.5 h-3.5" />
              <span>Saved ({favoriteKitchenIds.length})</span>
            </button>
          </div>
        </div>

        {/* Interactive Locality Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#EAE8E1] dark:bg-[#1C1B19] rounded-lg w-fit">
          {localities.map((loc) => (
            <button
              key={loc}
              type="button"
              onClick={() => setSelectedLocality(loc)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedLocality === loc
                  ? 'bg-white dark:bg-[#2C2B27] text-[#141412] dark:text-[#F3F2EC] shadow-sm'
                  : 'text-[#61605A] dark:text-[#A4A29A] hover:text-[#141412] dark:hover:text-[#F3F2EC]'
              }`}
            >
              {loc}
            </button>
          ))}
        </div>

        {filteredKitchens.length === 0 ? (
          <div className="p-12 text-center bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl">
            <p className="text-sm font-medium text-[#141412] dark:text-[#F3F2EC]">
              No kitchens match your current filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedLocality('All');
                setSearchQuery('');
                setShowSavedOnly(false);
              }}
              className="mt-3 px-4 py-2 text-xs font-semibold text-white bg-[#C84B16] rounded-md cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredKitchens.map((kitchen) => {
              const isFav = favoriteKitchenIds.includes(kitchen.id);
              const isSelected = activeKitchen?.id === kitchen.id;
              return (
                <article
                  key={kitchen.id}
                  onClick={() => scrollToMenu(kitchen.id)}
                  className={`group cursor-pointer flex flex-col bg-white dark:bg-[#151513] rounded-2xl border transition-all duration-200 overflow-hidden ${
                    isSelected
                      ? 'border-[#C84B16] dark:border-[#E96832] shadow-md'
                      : 'border-[#E4E2DA] dark:border-[#272623] hover:-translate-y-0.5 hover:shadow-lg'
                  }`}
                >
                  <div className="relative aspect-[4/3] bg-[#ECEAE2] dark:bg-[#1E1D1B] overflow-hidden">
                    <ImageWithFallback
                      src={kitchen.imageUrl}
                      alt={`${kitchen.name} in ${kitchen.locality}`}
                      title={kitchen.name}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 ease-out"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(kitchen.id);
                      }}
                      className="absolute top-3 right-3 w-9 h-9 flex items-center justify-center rounded-lg bg-white/95 dark:bg-[#151513]/95 border border-[#E4E2DA] dark:border-[#2C2B27] text-[#141412] dark:text-[#F3F2EC] hover:text-[#C84B16] dark:hover:text-[#E96832] transition-colors"
                      aria-label={isFav ? `Remove ${kitchen.name} from saved` : `Save ${kitchen.name}`}
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          isFav ? 'fill-[#C84B16] text-[#C84B16] dark:fill-[#E96832] dark:text-[#E96832]' : ''
                        }`}
                      />
                    </button>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#61605A] dark:text-[#A4A29A]">
                        <span className="truncate">{kitchen.cuisine}</span>
                        <span className="font-mono tabular-nums shrink-0 text-[#141412] dark:text-[#F3F2EC] font-semibold inline-flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-[#C84B16] text-[#C84B16] dark:fill-[#E96832] dark:text-[#E96832]" />
                          {kitchen.rating.toFixed(1)}
                        </span>
                      </div>
                      <h3 className="font-display text-xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
                        {kitchen.name}
                      </h3>
                      <p className="text-xs leading-relaxed text-[#52524E] dark:text-[#B8B6AE] line-clamp-2">
                        {kitchen.description}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-[#E4E2DA] dark:border-[#272623] flex items-center justify-between gap-3">
                      <div className="text-xs text-[#52524E] dark:text-[#A4A29A] flex items-center gap-1.5 truncate">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{kitchen.locality}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{kitchen.prepMinutes}m</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            kitchen.capacityStatus === 'paused'
                              ? 'text-[#DC2626] dark:text-[#F87171] font-medium'
                              : kitchen.capacityStatus === 'busy'
                              ? 'text-[#B45309] dark:text-[#FBBF24] font-medium'
                              : 'text-[#15803D] dark:text-[#4ADE80] font-medium'
                          }
                        >
                          {kitchen.capacityStatus === 'open'
                            ? 'Open'
                            : kitchen.capacityStatus === 'busy'
                            ? 'High Demand'
                            : 'Paused'}
                        </span>
                      </div>

                      <span className="text-xs font-semibold text-[#C84B16] dark:text-[#E96832] whitespace-nowrap shrink-0">
                        {isSelected ? 'Selected' : 'View Menu →'}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: 2-Column Contiguous Tasting Menu & Guardrail Atelier */}
      {activeKitchen && (
        <section id="kitchen-menu-explorer" className="max-w-[1360px] mx-auto px-6 pb-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Sticky Left Kitchen Overview */}
            <aside className="lg:col-span-4 lg:sticky lg:top-24 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl overflow-hidden">
              <div className="aspect-[4/3] bg-[#ECEAE2] dark:bg-[#1E1D1B]">
                <ImageWithFallback
                  src={activeKitchen.imageUrl}
                  alt={activeKitchen.name}
                  title={activeKitchen.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 space-y-5">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#61605A] dark:text-[#A4A29A]">
                    <span>{activeKitchen.locality}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">PIN {activeKitchen.pinCode}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {activeKitchen.reviewCount} reviews
                    </span>
                  </div>
                  <h2 className="font-display text-2xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
                    {activeKitchen.name}
                  </h2>
                  <p className="text-xs leading-relaxed text-[#52524E] dark:text-[#B8B6AE]">
                    {activeKitchen.description}
                  </p>
                </div>

                <div className="pt-4 border-t border-[#E4E2DA] dark:border-[#272623] space-y-3">
                  <label className="flex items-center gap-2.5 text-xs font-medium text-[#141412] dark:text-[#F3F2EC] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hideAllergenDishes}
                      onChange={(e) => setHideAllergenDishes(e.target.checked)}
                      className="rounded border-[#DFDDD4] text-[#C84B16]"
                    />
                    <span>Hide dishes matching my allergens</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => onStartGroupOrderForKitchen(activeKitchen.id)}
                    className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-[#52524E] dark:text-[#B8B6AE] bg-[#F6F5F0] dark:bg-[#1E1D1B] border border-[#DFDDD4] dark:border-[#2C2B27] rounded-md hover:border-[#C84B16] dark:hover:border-[#E96832] hover:text-[#141412] dark:hover:text-[#F3F2EC] transition-colors cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Open Group Split Drawer</span>
                  </button>
                </div>
              </div>
            </aside>

            {/* Right Categorized Dishes List */}
            <div className="lg:col-span-8 bg-white dark:bg-[#151513] border border-[#E4E2DA] dark:border-[#272623] rounded-2xl overflow-hidden">
              <div className="px-6 py-5 border-b border-[#E4E2DA] dark:border-[#272623] flex items-center justify-between gap-4 bg-[#FAF9F5] dark:bg-[#1A1917]">
                <div>
                  <h3 className="font-display text-xl font-semibold text-[#141412] dark:text-[#F3F2EC]">
                    Kitchen Menu &amp; Allergen Matrix
                  </h3>
                  <p className="text-xs text-[#61605A] dark:text-[#A4A29A] mt-0.5">
                    {activeKitchen.cuisine} · Est. prep {activeKitchen.prepMinutes} mins
                  </p>
                </div>
                <span className="font-mono tabular-nums text-xs text-[#61605A] dark:text-[#A4A29A]">
                  {activeKitchen.menuItems.length} dishes
                </span>
              </div>

              {activeCartKitchenId !== null && activeCartKitchenId !== activeKitchen.id && (
                <div className="px-6 py-3 bg-[#FFFBEB] dark:bg-[#292111] border-b border-[#FDE68A] dark:border-[#574217] text-xs text-[#92400E] dark:text-[#FCD34D] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Your bag holds dishes from another kitchen. Adding a dish here switches your bag to{' '}
                    {activeKitchen.name}.
                  </span>
                </div>
              )}

              <div className="divide-y divide-[#E4E2DA] dark:divide-[#272623]">
                {activeKitchen.menuItems
                  .filter((item) => {
                    if (!hideAllergenDishes) return true;
                    return !item.allergens.some((a) => activeUserAllergies.has(a.toLowerCase()));
                  })
                  .map((item) => {
                    const matchedAllergens = item.allergens.filter((a) =>
                      activeUserAllergies.has(a.toLowerCase())
                    );
                    const hasConflict = matchedAllergens.length > 0;
                    const kitchenPaused = activeKitchen.capacityStatus === 'paused';

                    return (
                      <div
                        key={item.id}
                        className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAF9F5] dark:hover:bg-[#1A1917] transition-colors"
                      >
                        <div className="flex items-start gap-4 flex-1 min-w-0">
                          <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden bg-[#ECEAE2] dark:bg-[#1E1D1B] border border-[#E4E2DA] dark:border-[#272623] shrink-0">
                            <ImageWithFallback
                              src={item.imageUrl}
                              alt={item.name}
                              title={item.name}
                              className="w-full h-full object-cover"
                            />
                          </div>

                          <div className="space-y-1.5 min-w-0 flex-1 max-w-xl">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[#61605A] dark:text-[#A4A29A]">
                              <span>{item.category}</span>
                              {item.dietaryTags.length > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#15803D] dark:text-[#4ADE80] font-medium">
                                    {item.dietaryTags.join(' / ')}
                                  </span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">{item.prepMinutes} min</span>
                            </div>

                            <h4 className="text-base font-semibold text-[#141412] dark:text-[#F3F2EC]">
                              {item.name}
                            </h4>
                            <p className="text-xs leading-relaxed text-[#52524E] dark:text-[#B8B6AE]">
                              {item.description}
                            </p>

                            <div className="pt-1 text-xs">
                              {item.allergens.length > 0 ? (
                                <span
                                  className={
                                    hasConflict
                                      ? 'inline-flex items-center gap-1.5 font-semibold text-[#DC2626] dark:text-[#F87171]'
                                      : 'text-[#61605A] dark:text-[#A4A29A]'
                                  }
                                >
                                  {hasConflict && <AlertTriangle className="w-3.5 h-3.5" />}
                                  <span>
                                    {hasConflict
                                      ? `Guardrail Conflict — Contains ${matchedAllergens.join(', ')}`
                                      : `Allergens: ${item.allergens.join(', ')}`}
                                  </span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[#15803D] dark:text-[#4ADE80] font-medium">
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Free of top 7 tracked allergens</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3 shrink-0 pl-28 sm:pl-0">
                          <span className="font-mono tabular-nums text-base font-semibold text-[#141412] dark:text-[#F3F2EC]">
                            ₹{item.priceInr}
                          </span>
                          <button
                            type="button"
                            disabled={!item.isAvailable || kitchenPaused}
                            onClick={() => onAddToCart(activeKitchen, item)}
                            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              !item.isAvailable || kitchenPaused
                                ? 'bg-[#E4E2DA] dark:bg-[#272623] text-[#73736D] cursor-not-allowed'
                                : hasConflict
                                ? 'bg-white dark:bg-[#1E1D1B] border border-[#DC2626] dark:border-[#F87171] text-[#DC2626] dark:text-[#F87171] hover:bg-[#FEF2F2] dark:hover:bg-[#2B1717]'
                                : 'bg-[#141412] dark:bg-[#F3F2EC] text-white dark:text-[#141412] hover:bg-[#C84B16] dark:hover:bg-[#E96832] dark:hover:text-white'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              {kitchenPaused
                                ? 'Kitchen Paused'
                                : !item.isAvailable
                                ? 'Sold Out'
                                : hasConflict
                                ? 'Add Anyway'
                                : 'Add to Bag'}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
