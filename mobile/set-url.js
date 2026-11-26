// Writes capacitor.config.json with your CRM server URL.
// Usage: CRM_URL=https://crm.renewfyindia.com node set-url.js
const fs = require('fs');
const url = (process.env.CRM_URL || '').trim().replace(/\/+$/, '');
const cfg = {
  server: { allowNavigation: ['*'] },
  appId: 'com.renewfy.crm',
  appName: 'Renewfy CRM',
  webDir: 'www',
  android: { allowMixedContent: true },
};
if (url) {
  cfg.server = { url, cleartext: url.startsWith('http://') };
  // keep the CRM inside the app; tel:, WhatsApp etc. open in their own apps
  cfg.server.allowNavigation = [new URL(url).host];
}
fs.writeFileSync('capacitor.config.json', JSON.stringify(cfg, null, 2));
console.log(url ? 'App will open: ' + url : 'No CRM_URL set — app will ask for the server address on first launch');
// also bake the URL into the fallback setup screen
const html = fs.readFileSync('www/index.html', 'utf8').replace(/const DEFAULT_URL = '.*?';/, `const DEFAULT_URL = '${url}';`);
fs.writeFileSync('www/index.html', html);
