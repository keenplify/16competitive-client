// macOS can block Electron's main thread while Keychain asks for approval.
let markVisible: () => void
const visible = new Promise<void>((resolve) => {
  markVisible = resolve
})

export const launcherWindowShown = (): void => markVisible()
export const beforeProtectedRead = (): Promise<void> =>
  process.platform === 'darwin' ? visible : Promise.resolve()
