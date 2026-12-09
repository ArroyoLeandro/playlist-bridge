import { describe, expect, it } from 'vitest';
import type { TransferJob } from './model';
import { buildReport, reportToCsv } from './report';

const job: TransferJob = {
  sourcePlaylistId: 'sp1',
  sourcePlaylistName: 'Mix',
  targetTitle: 'Mix',
  privacy: 'private',
  targetPlaylistId: 'PL1',
  skipped: [],
  tracks: [
    {
      track: { id: 'a', title: 'Clocks', artists: ['Coldplay'], durationMs: 1 },
      status: 'inserted',
      match: { videoId: 'v1', title: 'Clocks', channelTitle: 'Coldplay - Topic', score: 9, confidence: 'confident' },
    },
    {
      track: { id: 'b', title: 'Yellow, "live"', artists: ['Coldplay'], durationMs: 1 },
      status: 'inserted',
      match: { videoId: 'v2', title: 'Yellow (Live)', channelTitle: 'Fan', score: 1, confidence: 'review' },
    },
    { track: { id: 'c', title: 'Lost Song', artists: ['Nobody'], durationMs: 1 }, status: 'notFound' },
    {
      track: { id: 'd', title: '=cmd', artists: ['X'], durationMs: 1 },
      status: 'failed',
      error: 'videoNotFound',
    },
  ],
};

describe('buildReport', () => {
  it('lists tracks not found, matches to review and failures, with video and manual search links', () => {
    const rows = buildReport(job);
    expect(rows.map((row) => [row.kind, row.title])).toEqual([
      ['review', 'Yellow, "live"'],
      ['notFound', 'Lost Song'],
      ['failed', '=cmd'],
    ]);
    expect(rows[0]?.videoUrl).toBe('https://www.youtube.com/watch?v=v2');
    expect(rows[1]?.videoUrl).toBeNull();
    expect(rows[0]).toMatchObject({ videoId: 'v2', videoChannel: expect.any(String) });
    expect(rows[1]).toMatchObject({ videoId: null, videoChannel: null });
    expect(rows[1]?.searchUrl).toBe('https://www.youtube.com/results?search_query=Nobody%20-%20Lost%20Song');
  });
});

describe('reportToCsv', () => {
  it('quotes fields, escapes quotes and neutralizes spreadsheet formulas', () => {
    const csv = reportToCsv(buildReport(job));
    const lines = csv.replace(/^﻿/, '').split('\r\n');
    expect(lines[0]).toBe('"Estado","Artista","Título","Video elegido","Enlace al video","Búsqueda manual","Motivo"');
    expect(lines[1]).toBe(
      '"Revisar","Coldplay","Yellow, ""live""","Yellow (Live)","https://www.youtube.com/watch?v=v2","https://www.youtube.com/results?search_query=Coldplay%20-%20Yellow%2C%20%22live%22",""',
    );
    expect(lines[3]).toContain('"El video ya no está disponible en YouTube"');
    expect(lines[3]).toContain('"\'=cmd"');
    expect(csv.startsWith('﻿')).toBe(true);
  });
});
