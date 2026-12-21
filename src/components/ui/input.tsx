import * as React from "react";
import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-[10px] border-[1.5px] border-ink/45 bg-white px-3.5 py-2.5 text-base text-ink transition-[border-color,box-shadow] outline-none placeholder:text-muted/70 hover:border-ink/70 focus-visible:border-violet focus-visible:ring-3 focus-visible:ring-violet/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        "aria-invalid:border-[#c8203c] aria-invalid:ring-3 aria-invalid:ring-[#d72645]/15",
        "file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-semibold file:text-ink",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
