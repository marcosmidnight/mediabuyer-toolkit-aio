/**
 * Troca a URL de miniatura pela versão em resolução máxima em sites conhecidos.
 * Se a versão "grande" falhar, o background volta para a URL original.
 */
export function upgradeImageUrl(url: string): string {
  try {
    const u = new URL(url);
    // X / Twitter
    if (u.hostname === 'pbs.twimg.com' && u.pathname.startsWith('/media/')) {
      u.searchParams.set('name', 'orig');
      return u.toString();
    }
    // Pinterest
    if (u.hostname === 'i.pinimg.com' && /^\/\d+x\d*\//.test(u.pathname)) {
      u.pathname = u.pathname.replace(/^\/\d+x\d*\//, '/originals/');
      return u.toString();
    }
    // Google (Fotos, Blogger, avatares): sufixo =s200, =w400-h300 etc.
    if (/(^|\.)(googleusercontent|ggpht)\.com$/.test(u.hostname) && /=[swh]\d+[^/]*$/.test(u.pathname)) {
      u.pathname = u.pathname.replace(/=[swh]\d+[^/]*$/, '=s0');
      return u.toString();
    }
    // Wikimedia: /thumb/a/ab/Arquivo.jpg/320px-Arquivo.jpg -> /a/ab/Arquivo.jpg
    if (u.hostname === 'upload.wikimedia.org' && u.pathname.includes('/thumb/')) {
      const m = u.pathname.match(/^(.*)\/thumb\/(.+?)\/[^/]+$/);
      if (m) {
        u.pathname = `${m[1]}/${m[2]}`;
        return u.toString();
      }
    }
    return url;
  } catch {
    return url;
  }
}
