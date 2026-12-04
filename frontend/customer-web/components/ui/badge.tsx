import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Badge({ className, ...props }: ComponentProps<"span">) {
  return <span data-slot="badge" className={cn("inline-flex w-fit items-center rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600", className)} {...props} />;
}
