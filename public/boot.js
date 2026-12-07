try {
  var s = JSON.parse(localStorage.getItem('morrow.settings') || '{}'), t = s.theme || 'dark';
  document.documentElement.dataset.theme = t === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t;
  if (s.speed !== undefined) document.documentElement.style.setProperty('--speed', String(s.speed));
} catch (e) {}
// Android phones install Morrow full screen so Chrome doesn't add its own navigation bar strip.
// Everything else (iPhone, iPad, desktop) keeps the standard standalone window.
try {
  if (navigator.userAgentData && navigator.userAgentData.mobile) document.getElementById('manifest').setAttribute('href', './manifest-mobile.webmanifest');
} catch (e) {}
