/** Let the browser save a file that is already loaded. */
export function saveFile(content: Blob, name: string): void {
  const url = URL.createObjectURL(content)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // The browser starts reading the file a little later.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
