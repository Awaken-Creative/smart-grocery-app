/**
 * Applies the saved theme before first paint so dark mode never flashes.
 * The value is "light", "dark" or "system" (default), stored in localStorage.
 */
export function ThemeScript() {
  const code = `(function(){try{var t=localStorage.getItem('cartwise-theme')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
