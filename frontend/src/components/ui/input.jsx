import * as React from "react"

import { cn } from "@/lib/utils"

const Input = React.forwardRef(({ className, type, onKeyDown, onPaste, onChange, ...props }, ref) => {
  const min = props.min !== undefined && props.min !== "" ? Number(props.min) : undefined
  const max = props.max !== undefined && props.max !== "" ? Number(props.max) : undefined
  const nonNegative = type === "number" && min !== undefined && min >= 0
  const handleKeyDown = (event) => {
    if (type === "number" && (event.key === "+" || (nonNegative && event.key === "-"))) event.preventDefault()
    onKeyDown?.(event)
  }
  const handleChange = (event) => {
    if (type === "number" && event.target.value !== "") {
      const n = Number(event.target.value)
      if ((nonNegative && n < 0) || (max !== undefined && !Number.isNaN(max) && n > max)) return
    }
    onChange?.(event)
  }
  const handlePaste = (event) => {
    if (type === "number" && event.clipboardData?.getData("text")?.includes("+")) {
      event.preventDefault()
      return
    }
    onPaste?.(event)
  }
  return (
    <input
      type={type}
      onKeyDown={handleKeyDown}
      onChange={onChange ? handleChange : undefined}
      onPaste={handlePaste}
      className={cn(
        "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        className
      )}
      ref={ref}
      {...props} />
  );
})
Input.displayName = "Input"

export { Input }
