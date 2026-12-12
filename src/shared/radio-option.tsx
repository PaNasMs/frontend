import type { ReactNode } from 'react'

export function RadioOption({
  name,
  value,
  checked,
  onSelect,
  children,
  className,
  preview,
}: {
  name: string
  value: string | number
  checked: boolean
  onSelect: () => void
  children: ReactNode
  className?: string
  preview?: string
}) {
  return (
    <label className={className ? 'radio-option ' + className : 'radio-option'} data-preview={preview}>
      <input
        className="sr-only"
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onSelect}
      />
      {children}
    </label>
  )
}
