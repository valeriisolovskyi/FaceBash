/**
 * Local (in-browser only) photo loading. Nothing here touches the network:
 * files are decoded with createImageBitmap and drawn to a Canvas.
 */

export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const ACCEPT_ATTR = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp'
const MAX_BYTES = 25 * 1024 * 1024
const MAX_DIM = 1600

/** Loads, validates and (if needed) downsizes a user-selected photo. */
export async function loadPhoto(file: File): Promise<HTMLCanvasElement> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const typeOk = ACCEPTED_TYPES.includes(file.type) || ['jpg', 'jpeg', 'png', 'webp'].includes(ext)
  if (!typeOk) throw new Error('Unsupported file type. Please choose a JPG, PNG or WEBP image.')
  if (file.size > MAX_BYTES) throw new Error('That image is too large (max 25 MB).')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('Could not read that image. The file may be corrupted or not a real image.')
  }
  if (bitmap.width < 128 || bitmap.height < 128) {
    bitmap.close()
    throw new Error('That image is too small. Please use a photo at least 128×128 pixels.')
  }
  const s = Math.min(1, MAX_DIM / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * s)
  canvas.height = Math.round(bitmap.height * s)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available in this browser.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}
