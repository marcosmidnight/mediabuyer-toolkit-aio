import { defineConfig } from 'wxt';

export default defineConfig({
  // Pasta visível: build/chrome é a que se carrega no Chrome ('Carregar sem compactação').
  outDir: 'build',
  outDirTemplate: '{{browser}}{{modeSuffix}}',
  manifest: {
    name: '__MSG_extName__',
    default_locale: 'en',
    short_name: 'AIO',
    description: '__MSG_extDescription__',
    author: { email: 'marsantosandr@icloud.com' },
    homepage_url: 'https://marcosmidnight.com',
    permissions: ['downloads', 'storage', 'scripting', 'activeTab', 'clipboardWrite', 'webRequest', 'offscreen', 'declarativeNetRequestWithHostAccess', 'debugger'],
    host_permissions: ['<all_urls>'],
    // A fonte da marca, usada pelos botões dentro das páginas.
    web_accessible_resources: [{ resources: ['fonts/*.woff2'], matches: ['<all_urls>'] }],
  },
});
