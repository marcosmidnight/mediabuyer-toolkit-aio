/** Textos do print da página (erros e nomes de pasta/arquivo nos Downloads). */
import { strings } from '@/core/i18n';

export const t = strings({
  en: {
    folder: 'Screenshots',
    site: 'site',
    page: 'page',
    part: ' (part {i} of {n})',
    tabNotVisible: 'The tab must be visible to take a screenshot',
    buildFailed: 'Couldn’t build the screenshot',
    saveFailed: 'Couldn’t save the screenshot',
    notStarted: 'Screenshot not started',
  },
  pt: {
    folder: 'Prints',
    site: 'site',
    page: 'pagina',
    part: ' (parte {i} de {n})',
    tabNotVisible: 'A aba precisa estar visível para o print',
    buildFailed: 'Falha ao montar o print',
    saveFailed: 'Falha ao salvar o print',
    notStarted: 'Print não iniciado',
  },
  de: {
    folder: 'Screenshots',
    site: 'Website',
    page: 'Seite',
    part: ' (Teil {i} von {n})',
    tabNotVisible: 'Der Tab muss für den Screenshot sichtbar sein',
    buildFailed: 'Screenshot konnte nicht erstellt werden',
    saveFailed: 'Screenshot konnte nicht gespeichert werden',
    notStarted: 'Screenshot nicht gestartet',
  },
});
