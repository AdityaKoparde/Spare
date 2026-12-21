import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

const hardShadow =
  "shadow-[2px_2px_0_#1d1236] hover:-translate-x-px hover:-translate-y-px hover:shadow-[3px_3px_0_#1d1236] active:translate-x-0 active:translate-y-0 active:shadow-none";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-[10px] border-[1.5px] border-ink text-sm font-bold whitespace-nowrap transition-[transform,box-shadow,background-color,color,border-color] duration-150 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet disabled:pointer-events-none disabled:opacity-45 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: `bg-sun text-ink ${hardShadow} hover:bg-[#ffa54f]`,
        cta: `bg-sun text-ink ${hardShadow} hover:bg-[#ffa54f]`,
        lime: `bg-lime text-ink ${hardShadow} hover:bg-[#b2f75d]`,
        violet: `bg-violet text-paper ${hardShadow} hover:bg-[#8a52f5]`,
        secondary: `bg-paper text-ink ${hardShadow} hover:bg-white`,
        outline: "border-ink/30 bg-transparent text-ink hover:border-ink hover:bg-ink/5",
        ghost: "border-transparent bg-transparent text-ink hover:bg-ink/8",
        paper:
          "border-paper/70 bg-transparent text-paper hover:border-paper hover:bg-paper/10 focus-visible:outline-paper",
        destructive: `border-ink bg-[#d72645] text-white ${hardShadow} hover:bg-[#e13a57]`,
        link: "border-transparent bg-transparent text-violet underline-offset-4 hover:underline",
      },
      size: {
        default: "h-11 px-5 py-2.5",
        xs: "h-7 gap-1.5 px-3 text-xs",
        sm: "h-9 gap-1.5 px-4 text-[13px]",
        lg: "h-12 gap-2.5 px-6 text-[15px]",
        icon: "size-11",
        "icon-xs": "size-7",
        "icon-sm": "size-9",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
