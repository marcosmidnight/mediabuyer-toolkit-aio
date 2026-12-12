import type { Lang } from '@/core/i18n';
import type { MediaItem } from './detect';

export interface VideoJob {
  id: string;
  label: string;
  phase: 'preparando' | 'baixando' | 'juntando' | 'salvando' | 'concluido' | 'erro' | 'cancelado';
  done: number;
  total: number;
  bytes: number;
  filename: string;
  error?: string;
}

/** Opção de qualidade mostrada no popup. `value` volta na hora de baixar. */
export interface VariantOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/** O que o popup mostra para cada vídeo detectado. */
export interface MediaView extends Omit<MediaItem, 'kind'> {
  kind: MediaItem['kind'] | 'split';
  variants?: VariantOption[];
  /** Há áudio separado que será juntado automaticamente. */
  mergesAudio?: boolean;
  duration?: number;
  isLive?: boolean;
  blocked?: boolean;
  /** Playlist/faixa que já aparece dentro de outro item (o popup esconde). */
  hidden?: boolean;
  note?: string;
}

/** Como baixar: o offscreen recebe uma destas. */
export type JobSpec =
  | { mode: 'hls'; url: string; audioUrl?: string }
  | { mode: 'dash'; url: string; videoId?: string; audioId?: string }
  | { mode: 'split'; videoUrl: string; audioUrl?: string };

export interface DashSummary {
  isLive: boolean;
  drm: boolean;
  duration: number;
  multiPeriod: boolean;
  videos: { id: string; label: string; webm: boolean }[];
  audios: { id: string; label: string; webm: boolean }[];
}

/** Mensagens entre background e o documento offscreen. */
export type OffscreenMsg =
  | { target: 'offscreen'; type: 'job'; id: string; spec: JobSpec; filename: string; lang?: Lang }
  | { target: 'offscreen'; type: 'inspect-dash'; url: string; lang?: Lang }
  | { target: 'offscreen'; type: 'cancel'; id: string }
  | { target: 'offscreen'; type: 'revoke'; blobUrl: string }
  | { target: 'offscreen'; type: 'shot-start'; id: string; cssW: number; cssH: number; outScale: number; format: 'png' | 'jpg'; quality: number }
  | { target: 'offscreen'; type: 'shot-tile'; id: string; dataUrl: string; y: number; viewW: number; viewH: number }
  | { target: 'offscreen'; type: 'shot-finish'; id: string };

export type FromOffscreen =
  | { type: 'video-job-update'; job: Partial<VideoJob> & { id: string } }
  | { type: 'video-ready'; id: string; blobUrl: string; filename: string; bytes: number };
