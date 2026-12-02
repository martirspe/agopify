(() => {
  const key = 'agopify-appearance';
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const valid = (value) => ['light', 'dark', 'system'].includes(value);
  const host = location.hostname;
  const domain = ['agopify.com', 'www.agopify.com', 'app.agopify.com'].includes(host)
    ? '; Domain=agopify.com'
    : '';
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  let preference = 'system';

  function readPreference() {
    const cookie = document.cookie.match(/(?:^|;\s*)agopify-appearance=([^;]*)/)?.[1];
    if (valid(cookie)) return cookie;
    try {
      const stored = localStorage.getItem(key);
      if (valid(stored)) return stored;
    } catch {
      // The browser can disable local storage independently of cookies.
    }
    return null;
  }

  function apply() {
    root.dataset['appearance'] = preference;
    root.dataset['theme'] = preference === 'system' ? (media.matches ? 'dark' : 'light') : preference;
    window.dispatchEvent(new Event('agopify:appearance-changed'));
  }

  function sync() {
    preference = readPreference() ?? preference;
    apply();
  }

  window.addEventListener('agopify:set-appearance', (event) => {
    if (!valid(event.detail)) return;
    preference = event.detail;
    document.cookie = `${key}=${preference}; Path=/; Max-Age=31536000; SameSite=Lax${domain}${secure}`;
    try {
      localStorage.setItem(key, preference);
    } catch {
      // The selection still applies in memory.
    }
    apply();
  });

  media.addEventListener('change', apply);
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) sync();
  });
  window.addEventListener('focus', sync);
  window.addEventListener('pageshow', sync);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) sync();
  });
  window.cookieStore?.addEventListener('change', (event) => {
    if (event.changed.some((cookie) => cookie.name === key)) sync();
  });
  sync();
})();
