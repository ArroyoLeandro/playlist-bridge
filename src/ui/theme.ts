export type Theme = 'dark' | 'light';

const THEME_KEY = 'pb.theme';

/** Dark is the default, as on the reference design; light is an explicit choice. */
export function readTheme(storage: Pick<Storage, 'getItem'>): Theme {
  try {
    return storage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(storage: Pick<Storage, 'setItem'>, theme: Theme): void {
  try {
    storage.setItem(THEME_KEY, theme);
  } catch {
    // Storage may be full or blocked; the choice then lasts until the tab closes.
  }
}

export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  root.classList.toggle('light', theme === 'light');
  root.style.colorScheme = theme;
}
