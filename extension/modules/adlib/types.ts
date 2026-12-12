export interface AdMedia {
  kind: 'video' | 'image';
  url: string;
  /** Capa do vídeo (só para vídeos). */
  previewUrl?: string;
}

export interface AdRecord {
  id: string;
  pageId: string;
  pageName: string;
  pageUrl: string;
  isActive: boolean;
  startDate: string; // AAAA-MM-DD
  endDate: string;
  daysActive: number;
  platforms: string[];
  format: string; // VIDEO, IMAGE, CAROUSEL, DCO...
  variations: number;
  ctaText: string;
  ctaType: string;
  title: string;
  body: string;
  caption: string;
  linkDescription: string;
  linkUrl: string;
  pageCategories: string[];
  pageLikes: number | null;
  media: AdMedia[];
  libraryUrl: string;
  thumb: string;
}

export interface AdlibContext {
  /** Rótulo usado na pasta: termo buscado, anunciante ou "biblioteca". */
  label: string;
  country: string;
  url: string;
}

export interface AdlibDownloadOptions {
  videos: boolean;
  images: boolean;
  covers: boolean;
  csv: boolean;
  csvSeparator: ',' | ';';
}
