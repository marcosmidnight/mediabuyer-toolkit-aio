import { installUnblock } from '@/modules/guard/unblock-page';

/** Injetado só nos sites desbloqueados (registrado pelo background, mundo da página). */
export default defineUnlistedScript(() => {
  installUnblock();
});
