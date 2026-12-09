import {
  Baby,
  Bike,
  BookOpen,
  Briefcase,
  Bus,
  Car,
  CircleEllipsis,
  Coffee,
  Dog,
  Dumbbell,
  Gamepad2,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  Music,
  PartyPopper,
  PawPrint,
  Percent,
  PiggyBank,
  Plane,
  Receipt,
  Repeat,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Target,
  TrendingUp,
  Utensils,
  Wallet,
  Wifi,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';

/** Ícones disponíveis para categorias e metas (nome salvo no banco → componente). */
export const ICONS: Record<string, LucideIcon> = {
  utensils: Utensils,
  'shopping-cart': ShoppingCart,
  coffee: Coffee,
  home: Home,
  car: Car,
  bus: Bus,
  bike: Bike,
  'graduation-cap': GraduationCap,
  'book-open': BookOpen,
  'heart-pulse': HeartPulse,
  dumbbell: Dumbbell,
  'party-popper': PartyPopper,
  'gamepad-2': Gamepad2,
  music: Music,
  repeat: Repeat,
  wifi: Wifi,
  smartphone: Smartphone,
  'shopping-bag': ShoppingBag,
  shirt: Shirt,
  gift: Gift,
  receipt: Receipt,
  zap: Zap,
  wrench: Wrench,
  'paw-print': PawPrint,
  dog: Dog,
  baby: Baby,
  plane: Plane,
  laptop: Laptop,
  briefcase: Briefcase,
  sparkles: Sparkles,
  percent: Percent,
  'trending-up': TrendingUp,
  'piggy-bank': PiggyBank,
  landmark: Landmark,
  wallet: Wallet,
  target: Target,
  'circle-ellipsis': CircleEllipsis,
};

export const ICON_NAMES = Object.keys(ICONS);

export function DynamicIcon({ name, size = 18 }: { name: string; size?: number }) {
  const Icon = ICONS[name] ?? CircleEllipsis;
  return <Icon size={size} strokeWidth={1.9} />;
}

/** Ícone em "chip" colorido suavemente com a cor da categoria. */
export function IconChip({ name, color, size = 38 }: { name: string; color?: string; size?: number }) {
  return (
    <span
      className="icon-chip"
      style={{
        width: size,
        height: size,
        background: color ? `color-mix(in srgb, ${color} 14%, transparent)` : undefined,
        color: color ? `color-mix(in srgb, ${color} 85%, var(--text))` : undefined,
      }}
    >
      <DynamicIcon name={name} size={Math.round(size * 0.47)} />
    </span>
  );
}

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="var(--text)" />
      <path d="M20 44V20l24 24V20" fill="none" stroke="var(--bg)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="44" cy="20" r="5" fill="#8b93f0" />
    </svg>
  );
}
