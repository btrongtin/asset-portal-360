import { useId } from 'react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { ProductVariant } from '@/domain/product'

interface VariantPickerProps {
  variants: Array<Pick<ProductVariant, 'id' | 'name'>>
  value: string
  onChange: (variantId: string) => void
}

/** Colour switcher: a segmented control where exactly one colour is always selected. */
export function VariantPicker({ variants, value, onChange }: VariantPickerProps) {
  const labelId = useId()
  return (
    <div className="flex flex-col gap-2">
      <p id={labelId} className="text-sm text-ink-3">
        Colour
      </p>
      <ToggleGroup
        type="single"
        value={value}
        // Radix reports '' when the selected item is clicked again; a colour is always shown.
        onValueChange={(next) => {
          if (next && next !== value) onChange(next)
        }}
        aria-labelledby={labelId}
        spacing={1}
        className="rounded-input bg-paper-2 p-1"
      >
        {variants.map((variant) => (
          <ToggleGroupItem key={variant.id} value={variant.id} className="rounded-input">
            {variant.name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}
