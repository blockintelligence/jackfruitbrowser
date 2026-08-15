export function applyTheme(theme: string | undefined): void {
  document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark'
}

export function bindTheme(): () => void {
  const off = window.jackfruit.on('theme:updated', (t) => applyTheme(typeof t === 'string' ? t : 'dark'))
  void window.jackfruit.settings.get().then((s) => {
    const theme = (s as { theme?: string } | null)?.theme
    applyTheme(theme)
  })
  return off
}
