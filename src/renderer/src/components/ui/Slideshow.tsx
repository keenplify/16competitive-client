import { useEffect, useState, type JSX } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

export interface Slide {
  src: string
  caption: string
}

interface SlideshowProps {
  slides: readonly Slide[]
  label: string
  previousLabel: string
  nextLabel: string
  /** Accessible name for a dot; receives the 1-based slide number. */
  showLabel: (number: number) => string
  intervalMs?: number
  className?: string
}

/**
 * A fixed 16:9 crossfading image slideshow. Every slide is stacked in the same
 * frame, so changing slides or loading an image never moves the layout.
 * Auto-advance pauses on hover, keyboard focus and reduced-motion preference.
 */
export function Slideshow({
  slides,
  label,
  previousLabel,
  nextLabel,
  showLabel,
  intervalMs = 5000,
  className
}: SlideshowProps): JSX.Element | null {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const count = slides.length

  useEffect(() => {
    if (paused || count < 2) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % count), intervalMs)
    return () => window.clearInterval(timer)
  }, [paused, count, intervalMs])

  if (count === 0) return null
  const current = slides[index % count]
  const go = (step: number): void => setIndex((value) => (value + step + count) % count)

  return (
    <section
      aria-roledescription="carousel"
      aria-label={label}
      className={twMerge('group relative aspect-video w-full overflow-hidden bg-black', className)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') go(-1)
        else if (event.key === 'ArrowRight') go(1)
      }}
    >
      {slides.map((slide, slideIndex) => (
        <img
          key={slide.src}
          src={slide.src}
          alt={slide.caption}
          aria-hidden={slideIndex !== index}
          draggable={false}
          className={twMerge(
            'absolute inset-0 size-full object-cover transition-opacity duration-500 motion-reduce:transition-none',
            slideIndex === index ? 'opacity-100' : 'opacity-0'
          )}
        />
      ))}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/80 to-transparent pt-6 pr-16 pb-2 pl-3">
        <p className="truncate text-xs font-semibold text-white" aria-live="polite">
          {current.caption}
        </p>
      </div>
      {count > 1 && (
        <>
          <button
            type="button"
            aria-label={previousLabel}
            className="absolute top-1/2 left-0 grid size-8 -translate-y-1/2 place-items-center rounded-none bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-black/75 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-sky-300"
            onClick={() => go(-1)}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={nextLabel}
            className="absolute top-1/2 right-0 grid size-8 -translate-y-1/2 place-items-center rounded-none bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-black/75 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-sky-300"
            onClick={() => go(1)}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
          <div className="absolute right-2 bottom-2 flex gap-1">
            {slides.map((slide, slideIndex) => (
              <button
                key={slide.src}
                type="button"
                aria-label={showLabel(slideIndex + 1)}
                aria-current={slideIndex === index}
                className={twMerge(
                  'h-1.5 w-4 rounded-none transition-colors focus-visible:outline-2 focus-visible:outline-sky-300',
                  slideIndex === index ? 'bg-sky-300' : 'bg-white/40 hover:bg-white/70'
                )}
                onClick={() => setIndex(slideIndex)}
              />
            ))}
          </div>
        </>
      )}
    </section>
  )
}
