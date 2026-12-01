import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// Adapted to the Coral tokens: a static tag (not a control), colour only through tokens,
// no transition and no focus ring of its own.
const badgeVariants = cva(
  "inline-flex h-5 w-fit shrink-0 items-center rounded-input px-1.5 text-xs font-medium whitespace-nowrap tabular-nums",
  {
    variants: {
      tone: {
        neutral: "bg-paper-2 text-ink-2",
        success: "bg-success/10 text-success",
        error: "bg-error/10 text-error",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  }
)

function Badge({
  className,
  tone = "neutral",
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      data-tone={tone}
      className={cn(badgeVariants({ tone }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
