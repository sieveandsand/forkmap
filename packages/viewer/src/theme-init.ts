// Runs before first paint so the page never flashes the wrong theme.
function storedTheme(): string | null {
  try {
    return localStorage.getItem('forkmap.theme');
  } catch {
    return null;
  }
}

const stored = storedTheme();
const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;
document.documentElement.dataset.theme =
  stored === 'light' || stored === 'dark' ? stored : prefersLight ? 'light' : 'dark';
