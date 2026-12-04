import { BbqIcon } from "./bbq-icon";
import type { ComponentProps } from "react";

function icon(name: ComponentProps<typeof BbqIcon>["name"]) {
  return function ReferenceIcon({ size, ...props }: {
    size?: number; fill?: string; strokeWidth?: number; "aria-hidden"?: boolean;
  }) {
    return <BbqIcon name={name} size={size} {...props} />;
  };
}
export const ChevronDown = icon("down");
export const ChevronRight = icon("next");
export const Flame = icon("flame");
export const Search = icon("search");
export const ShoppingBag = icon("bag");
export const UserRound = icon("user");
export const UtensilsCrossed = icon("menu");
export const X = icon("close");
export const ClipboardList = icon("orders");
export const MapPin = icon("pin");
export const MessageCircle = icon("chat");
export const ShieldCheck = icon("shield");
