import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input data-slot="input" className={cn("h-11 w-full min-w-0 rounded-md border border-neutral-200 bg-white px-3 text-base placeholder:text-neutral-500 sm:text-sm", className)} {...props} />;
}
