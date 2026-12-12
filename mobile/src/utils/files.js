import { Platform } from 'react-native'
import * as DocumentPicker from 'expo-document-picker'
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { inflateSync } from 'fflate'
import { setInflateRaw } from './spreadsheetReader'

// React Native has no DecompressionStream; give the shared .xlsx reader a JS inflate.
if (typeof DecompressionStream === 'undefined') setInflateRaw((bytes) => inflateSync(bytes))

/**
 * Opens the system file picker. Resolves to { name, text(), arrayBuffer() } (the shape the shared
 * statement reader expects, same as a browser File) or null when the user cancels.
 */
export async function pickFile(types = ['*/*']) {
  const result = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true, multiple: false })
  if (result.canceled || !result.assets?.length) return null
  const asset = result.assets[0]
  if (Platform.OS === 'web' && asset.file) return asset.file
  const file = new File(asset.uri)
  return {
    name: asset.name || 'file',
    text: () => file.text(),
    arrayBuffer: async () => {
      const bytes = await file.bytes()
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    }
  }
}

/** Saves text to a file and opens the share sheet (Drive, WhatsApp, Files…). On web it downloads. */
export async function shareTextFile(name, content, mimeType = 'application/json') {
  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: mimeType })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    return true
  }
  const file = new File(Paths.cache, name)
  if (file.exists) file.delete()
  file.create()
  await file.write(content)
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.')
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name, UTI: mimeType === 'application/json' ? 'public.json' : 'public.comma-separated-values-text' })
  return true
}
