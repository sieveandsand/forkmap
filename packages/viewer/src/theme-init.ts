// Runs before first paint so the page never flashes the wrong theme.
let stored: string | null = null;
try {
  stored = localStorage.getItem('forkmap.theme');
} catch {
  stored = null;
}
const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;
document.documentElement.dataset.theme =
  stored === 'light' || stored === 'dark' ? stored : prefersLight ? 'light' : 'dark';
