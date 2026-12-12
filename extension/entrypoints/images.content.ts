import { initLang } from '@/core/settings';
import { startImageHover } from '@/modules/images/hover';

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  runAt: 'document_idle',
  async main() {
    await initLang();
    void startImageHover();
  },
});
