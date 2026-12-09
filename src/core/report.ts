import type { TransferJob } from './model';
import { searchQuery } from './transfer';

export type ReportKind = 'review' | 'notFound' | 'failed';

export interface ReportRow {
  /** The source track, so the report's actions can act on it. */
  trackId: string;
  kind: ReportKind;
  artist: string;
  title: string;
  videoTitle: string | null;
  videoUrl: string | null;
  /** For the inline player and the thumbnail. */
  videoId: string | null;
  videoChannel: string | null;
  searchUrl: string;
  error?: string;
}

/** Tracks the user should check by hand: not found, matched "to review", or failed. */
export function buildReport(job: TransferJob): ReportRow[] {
  const rows: ReportRow[] = [];
  for (const entry of job.tracks) {
    const kind: ReportKind | null =
      entry.status === 'notFound'
        ? 'notFound'
        : entry.status === 'failed'
          ? 'failed'
          : entry.match?.confidence === 'review'
            ? 'review'
            : null;
    if (!kind) continue;
    rows.push({
      trackId: entry.track.id,
      kind,
      artist: entry.track.artists.join(', '),
      title: entry.track.title,
      videoTitle: entry.match?.title ?? null,
      videoUrl: entry.match ? `https://www.youtube.com/watch?v=${encodeURIComponent(entry.match.videoId)}` : null,
      videoId: entry.match?.videoId ?? null,
      videoChannel: entry.match?.channelTitle ?? null,
      searchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery(entry.track))}`,
      error: entry.error,
    });
  }
  return rows;
}

/** Plain-language reasons for the YouTube errors a single track can hit. */
export function failureReason(code: string | undefined): string {
  switch (code) {
    case undefined:
      return '';
    case 'videoNotFound':
      return 'El video ya no está disponible en YouTube';
    case 'forbidden':
      return 'YouTube no permite agregar este video a una playlist';
    case 'videoAlreadyInAnotherSeriesPlaylist':
      return 'El video ya pertenece a una serie de otra playlist';
    default:
      return `Error de YouTube (${code})`;
  }
}

const KIND_LABEL: Record<ReportKind, string> = {
  review: 'Revisar',
  notFound: 'No encontrado',
  failed: 'Error al agregar',
};

function csvField(value: string): string {
  // A leading =, +, - or @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** CSV with a UTF-8 BOM so spreadsheet apps read accents correctly. */
export function reportToCsv(rows: ReportRow[]): string {
  const header = ['Estado', 'Artista', 'Título', 'Video elegido', 'Enlace al video', 'Búsqueda manual', 'Motivo'];
  const lines = rows.map((row) =>
    [
      KIND_LABEL[row.kind],
      row.artist,
      row.title,
      row.videoTitle ?? '',
      row.videoUrl ?? '',
      row.searchUrl,
      failureReason(row.error),
    ]
      .map(csvField)
      .join(','),
  );
  return `﻿${[header.map(csvField).join(','), ...lines].join('\r\n')}`;
}
