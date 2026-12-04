import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const mergeUtilities = extendTailwindMerge({
  prefix: "tw",
  extend: {
    theme: {
      text: [
        "display-xl",
        "heading-lg",
        "heading-md",
        "label-sm",
        "mono-eyebrow",
        "button-lg",
        "button-md",
        "code",
      ],
      radius: ["category", "cta"],
      shadow: ["whisper", "floating"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return mergeUtilities(clsx(inputs));
}
