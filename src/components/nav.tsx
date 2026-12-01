"use client";

import {
  ArrowsLeftRight,
  ChartBar,
  MonitorPlay,
  Package,
  ShoppingBagOpen,
  Storefront,
  UsersThree,
} from "@phosphor-icons/react";
import type { NavItem } from "@/components/Shell";

/** Buyer navigation. The cart is the one action that stands out on both devices. */
export const buyerNav = (cartCount: number): NavItem[] => [
  { href: "/market", label: "Market", short: "Market", icon: Storefront },
  {
    href: "/cart",
    label: "Cart",
    short: "Cart",
    icon: ShoppingBagOpen,
    primary: true,
    count: cartCount || undefined,
  },
];

/** Admin navigation. Labels shorten on phone rather than truncating. */
export const adminNav: NavItem[] = [
  { href: "/admin", label: "Overview", short: "Home", icon: ChartBar },
  { href: "/admin/groups", label: "Groups", short: "Groups", icon: UsersThree },
  { href: "/admin/products", label: "Products", short: "Items", icon: Package },
  { href: "/admin/points", label: "Points", short: "Points", icon: ArrowsLeftRight },
  { href: "/board", label: "Board", short: "Board", icon: MonitorPlay },
];
