export async function isApiAvailable(): Promise<boolean> {
  try {
    const response = await fetch('/api/v1/health')
    return response.ok
  } catch {
    return false
  }
}
