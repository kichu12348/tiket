import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Unstyled-by-default textarea. Border, radius, padding and colors come from
 * the caller's `className`, so a CSS module can own the look.
 */
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "block w-full min-w-0 outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
