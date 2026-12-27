import { highlightActiveDownload } from '../skins/asset-download-gate'
import { highlightHelperUpdate } from './helper-update-toast'

/**
 * Called first by every join, create and queue click. While the Web Helper updates or game
 * files download, the click only draws attention to that toast: true means do nothing else.
 */
export function highlightBusyToast(): boolean {
  return highlightHelperUpdate() || highlightActiveDownload()
}
