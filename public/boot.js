try {
  var s = JSON.parse(localStorage.getItem('morrow.settings') || '{}'), t = s.theme || 'dark';
  document.documentElement.dataset.theme = t === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t;
  if (s.speed !== undefined) document.documentElement.style.setProperty('--speed', String(s.speed));
} catch (e) {}
