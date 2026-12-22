import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'

/** Draws `image` in white, as the app shows the 1.6 Competitive mark on dark backgrounds. */
const whiten = (image: CanvasImageSource, width: number, height: number): HTMLCanvasElement => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  context.filter = 'brightness(0) invert(1)'
  context.drawImage(image, 0, 0, width, height)
  return canvas
}

const loadImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Logo unavailable'))
    image.src = url
  })

/**
 * The logo and accent colour for the end card of a highlight reel: the community's own when the
 * player is in one, otherwise the 1.6 Competitive mark. The image is fetched
 * as data so the canvas stays readable for MP4 export.
 */
export async function endCardBrand(): Promise<{ logo: CanvasImageSource | null; accent?: string }> {
  const branding = usePartnerBrandingStore.getState().branding
  if (branding?.logoUrl) {
    try {
      const response = await fetch(branding.logoUrl, { credentials: 'omit', redirect: 'error' })
      if (response.ok)
        return {
          logo: await createImageBitmap(await response.blob()),
          accent: branding.primaryColor
        }
    } catch {
      // A community logo that cannot be read falls back to the service's own.
    }
  }
  try {
    const mark = await loadImage(new URL('./favicon.svg', document.baseURI).toString())
    // The mark wraps a 1254 px image: whiten it at full size and let the
    // card scale it down in steps, which keeps the edges sharp.
    return { logo: whiten(mark, 1254, 1254) }
  } catch {
    return { logo: null }
  }
}
