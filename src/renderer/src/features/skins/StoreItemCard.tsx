import type { ComponentProps } from 'react'
import { twMerge } from 'tailwind-merge'

export function StoreItemCard({ className, ...props }: ComponentProps<'article'>) {
  return (
    <article
      className={twMerge(
        'flex min-h-72 flex-col border border-white/10 bg-neutral-900/90 p-5',
        className
      )}
      {...props}
    />
  )
}
