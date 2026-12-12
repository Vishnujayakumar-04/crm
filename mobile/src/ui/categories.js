import {
  UtensilsCrossed,
  ShoppingBasket,
  House,
  Zap,
  Car,
  Fuel,
  ShoppingBag,
  HeartPulse,
  GraduationCap,
  Clapperboard,
  Repeat,
  User,
  Users,
  Landmark,
  TrendingUp,
  ArrowLeftRight,
  CircleDashed,
  Briefcase,
  Laptop,
  Store,
  Percent,
  Coins,
  Sparkles,
  RotateCcw,
  Gift
} from 'lucide-react-native'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../utils/portfolioSync'

// Mid-tone hues that read on both the light and dark surfaces
const EXPENSE_META = {
  Food: { icon: UtensilsCrossed, color: '#D9772B' },
  Groceries: { icon: ShoppingBasket, color: '#5E9A35' },
  Rent: { icon: House, color: '#7559C2' },
  Bills: { icon: Zap, color: '#B08408' },
  Travel: { icon: Car, color: '#2D7FB8' },
  Fuel: { icon: Fuel, color: '#A65A22' },
  Shopping: { icon: ShoppingBag, color: '#D04A7E' },
  Healthcare: { icon: HeartPulse, color: '#22A085' },
  Education: { icon: GraduationCap, color: '#5566BD' },
  Entertainment: { icon: Clapperboard, color: '#9658B3' },
  Subscriptions: { icon: Repeat, color: '#1597BB' },
  Personal: { icon: User, color: '#B0469C' },
  Family: { icon: Users, color: '#D2607C' },
  'EMI / Loans': { icon: Landmark, color: '#4A6FA0' },
  Investments: { icon: TrendingUp, color: '#1B875A' },
  Transfers: { icon: ArrowLeftRight, color: '#8E9896' },
  Other: { icon: CircleDashed, color: '#7F8A86' }
}

const INCOME_META = {
  Salary: { icon: Briefcase, color: '#0D8058' },
  Freelance: { icon: Laptop, color: '#2D7FB8' },
  Business: { icon: Store, color: '#7559C2' },
  Interest: { icon: Percent, color: '#B08408' },
  Dividend: { icon: Coins, color: '#1B875A' },
  Bonus: { icon: Sparkles, color: '#D9772B' },
  Refund: { icon: RotateCcw, color: '#1597BB' },
  Gift: { icon: Gift, color: '#D2607C' },
  Transfers: { icon: ArrowLeftRight, color: '#8E9896' },
  Other: { icon: CircleDashed, color: '#7F8A86' }
}

export function categoryMeta(name, kind = 'expense') {
  const table = kind === 'income' ? INCOME_META : EXPENSE_META
  return table[name] || EXPENSE_META[name] || INCOME_META[name] || EXPENSE_META.Other
}

export function categoriesFor(kind) {
  return kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
}

export const ASSET_COLORS = {
  Stock: '#2D7FB8',
  'Mutual Fund': '#7559C2',
  ETF: '#1597BB',
  Gold: '#B08408',
  Crypto: '#D9772B',
  Other: '#7F8A86',
  'Savings Account': '#5E9A35',
  'Fixed Deposit': '#0D8058',
  'Recurring Deposit': '#22A085',
  PPF: '#A65A22'
}
