import dicomImageLoader from '@cornerstonejs/dicom-image-loader'
import type { ParsedDataSet } from '../dicomTags'

/** The parsed Part-10 file of an image (already in the loader's cache, or fetched like the image). */
export async function loadDataSet(imageId: string): Promise<ParsedDataSet> {
  const wadouri = dicomImageLoader.wadouri as unknown as {
    parseImageId: (id: string) => { url: string }
    dataSetCacheManager: {
      get: (url: string) => ParsedDataSet | undefined
      isLoaded: (url: string) => boolean
      load: (url: string, req: undefined, imageId: string) => Promise<ParsedDataSet>
      unload: (url: string) => void
    }
  }
  const { url } = wadouri.parseImageId(imageId)
  const cached = wadouri.dataSetCacheManager.isLoaded(url) ? wadouri.dataSetCacheManager.get(url) : undefined
  if (cached) return cached
  const ds = await wadouri.dataSetCacheManager.load(url, undefined, imageId)
  wadouri.dataSetCacheManager.unload(url) // our use is a snapshot; leave the cache count as it was
  return ds
}
