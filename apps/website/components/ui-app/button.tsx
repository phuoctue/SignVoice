import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx } from "clsx";
import type * as React from "react";

const buttonVariants = cva(
  "inline-flex max-w-full min-w-0 items-center justify-center gap-2 whitespace-normal rounded-lg text-sm font-semibold transition-colors motion-reduce:transition-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-[var(--ui-primary)] text-[var(--ui-primary-foreground)]",
        destructive: "bg-destructive text-destructive-foreground hover:opacity-90",
        outline:
          "border border-border bg-card text-foreground hover:border-[var(--hover-border)] hover:text-[var(--primary-hover)]",
        secondary: "border border-input bg-secondary text-secondary-foreground hover:border-[var(--hover-border)]",
        ghost: "border-0 bg-transparent text-foreground hover:bg-accent hover:text-accent-foreground",
        link: "text-[var(--primary-hover)] underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-[44px] px-4 py-2",
        sm: "min-h-[38px] rounded-md px-3",
        lg: "min-h-[46px] rounded-lg px-6",
        icon: "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant = "default", size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp data-slot="button" data-variant={variant} className={clsx(buttonVariants({ variant, size, className }))} {...props} />;
}

export { buttonVariants };
