import type { ComponentProps } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-sm font-semibold transition-colors disabled:opacity-40",
  {
    variants: {
      variant: {
        default: "bg-brand text-white hover:bg-brand-active",
        secondary: "bg-neutral-100 text-foreground hover:bg-neutral-200",
        ghost: "text-foreground hover:bg-neutral-100",
      },
      size: {
        default: "h-11 px-4",
        icon: "size-11",
        "icon-sm": "size-8 min-h-8 min-w-8",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({
  className, variant, size, asChild, ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return <Component data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
