import { Fragment, useEffect, useRef, useState } from 'react';
import type { TransferJob } from '../../core/model';
import { buildReport, failureReason, type ReportKind, type ReportRow, reportToCsv } from '../../core/report';
import { parseVideoId } from '../../core/review';
import { VideoPlayer, videoThumbnail } from './VideoPlayer';

const KIND_LABEL: Record<ReportKind, string> = {
  review: 'Revisar',
  notFound: 'No encontrada',
  failed: 'No se pudo agregar',
};

function downloadCsv(job: TransferJob): void {
  const blob = new Blob([reportToCsv(buildReport(job))], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${job.sourcePlaylistName.replace(/[\/:*?"<>|]+/g, '_')} - revisar.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/** What happened after an action: shown above the list, since the fixed row leaves it. */
export interface ReviewFeedback {
  tone: 'success' | 'danger' | 'info';
  text: string;
}

/** One row open at a time: watching its video, or pasting another one. */
type Open = { trackId: string; mode: 'play' | 'edit' } | null;

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
    </svg>
  );
}

export function Report({
  job,
  disabled,
  onApprove,
  onUseVideo,
}: {
  job: TransferJob;
  /** True while the copy runs: the list stays readable but its actions wait. */
  disabled: boolean;
  onApprove: (trackIds: string[]) => ReviewFeedback;
  onUseVideo: (row: ReportRow, videoId: string) => Promise<ReviewFeedback>;
}) {
  const rows = buildReport(job);
  const skipped = job.skipped.length;
  const reviewIds = rows.filter((row) => row.kind === 'review').map((row) => row.trackId);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<Open>(null);
  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<ReviewFeedback | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // An opened row moves to the top of the list, so its player is not cut by the list's bottom edge.
  useEffect(() => {
    const list = listRef.current;
    if (!open || !list) return;
    const row = list.querySelector<HTMLElement>(`tr[data-track="${CSS.escape(open.trackId)}"]`);
    const head = list.querySelector('thead');
    if (row) list.scrollTo({ top: row.offsetTop - (head?.offsetHeight ?? 0), behavior: 'smooth' });
  }, [open?.trackId, open?.mode]);

  // Rows can leave the list (approved, replaced); a stale selection must not approve them twice.
  const chosen = reviewIds.filter((id) => selected.has(id));
  const allChosen = reviewIds.length > 0 && chosen.length === reviewIds.length;
  const locked = disabled || working;
  const pastedId = parseVideoId(link);

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  function approve(ids: string[]) {
    setFeedback(onApprove(ids));
    setSelected(new Set());
    if (open && ids.includes(open.trackId)) setOpen(null);
  }

  function openRow(trackId: string, mode: 'play' | 'edit') {
    if (open?.trackId === trackId && open.mode === mode) {
      setOpen(null);
      return;
    }
    setOpen({ trackId, mode });
    if (mode === 'edit') {
      setLink('');
      setLinkError(null);
    }
  }

  async function submit(row: ReportRow) {
    if (!pastedId) {
      setLinkError('Ese link no es de un video de YouTube. Copialo desde la barra del navegador o desde «Compartir».');
      return;
    }
    setWorking(true);
    const result = await onUseVideo(row, pastedId);
    setWorking(false);
    setFeedback(result);
    if (result.tone !== 'danger') setOpen(null);
  }

  function actions(row: ReportRow) {
    return (
      <>
        {row.kind === 'review' && (
          <button type="button" className="button small" onClick={() => approve([row.trackId])} disabled={locked}>
            Está bien
          </button>
        )}
        <button
          type="button"
          className="button small outline"
          onClick={() => openRow(row.trackId, 'edit')}
          disabled={locked}
          aria-expanded={open?.trackId === row.trackId && open.mode === 'edit'}
        >
          Usar otro video
        </button>
      </>
    );
  }

  return (
    <section className="report" aria-labelledby="report-title">
      <h3 id="report-title">Para revisar a mano</h3>
      {feedback && (
        <p className={`notice ${feedback.tone === 'info' ? '' : feedback.tone}`} role="status">
          {feedback.text}
        </p>
      )}
      {rows.length === 0 ? (
        <p>Todas las canciones procesadas hasta ahora tienen una coincidencia segura o ya las revisaste.</p>
      ) : (
        <>
          <p className="report-lead">
            {rows.length} {rows.length === 1 ? 'canción necesita' : 'canciones necesitan'} una mirada. Las de «Revisar»
            ya están en tu playlist, pero el video puede no ser la versión correcta: tocá la miniatura para verlo acá
            mismo. Las otras no se agregaron.
          </p>

          <div className="report-toolbar">
            {chosen.length > 0 ? (
              <>
                <span>
                  {chosen.length} {chosen.length === 1 ? 'seleccionada' : 'seleccionadas'}
                </span>
                <button type="button" className="button primary small" onClick={() => approve(chosen)} disabled={locked}>
                  Aprobar seleccionadas
                </button>
                <button type="button" className="button quiet small" onClick={() => setSelected(new Set())}>
                  Quitar selección
                </button>
              </>
            ) : (
              <span className="hint">
                {reviewIds.length > 0
                  ? 'Marcá las de «Revisar» que estén bien para aprobarlas juntas.'
                  : 'Pegá el link correcto en «Usar otro video».'}
              </span>
            )}
          </div>

          <div className="report-list" ref={listRef} tabIndex={0} aria-label="Canciones para revisar">
            <table>
              <thead>
                <tr>
                  <th scope="col" className="col-check">
                    {reviewIds.length > 0 && (
                      <input
                        type="checkbox"
                        aria-label="Seleccionar todas las de «Revisar»"
                        checked={allChosen}
                        onChange={() => setSelected(allChosen ? new Set() : new Set(reviewIds))}
                      />
                    )}
                  </th>
                  <th scope="col">Canción en Spotify</th>
                  <th scope="col">Video en YouTube</th>
                  <th scope="col" className="col-actions">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const song = `${row.artist} – ${row.title}`;
                  const mode = open?.trackId === row.trackId ? open.mode : null;
                  return (
                    <Fragment key={row.trackId}>
                      <tr className={mode ? 'open' : undefined} data-track={row.trackId}>
                        <td className="col-check">
                          {row.kind === 'review' && (
                            <input
                              type="checkbox"
                              aria-label={`Seleccionar ${song}`}
                              checked={selected.has(row.trackId)}
                              onChange={() => toggle(row.trackId)}
                            />
                          )}
                        </td>
                        <td>
                          <div className="song-cell">
                            <span className={`tag tag-${row.kind}`}>{KIND_LABEL[row.kind]}</span>
                            <strong>{row.title}</strong>
                            <span className="hint">{row.artist}</span>
                            {row.error && <small className="reason">{failureReason(row.error)}</small>}
                          </div>
                        </td>
                        <td>
                          {row.videoId ? (
                            <button
                              type="button"
                              className="video-cell"
                              onClick={() => openRow(row.trackId, 'play')}
                              aria-expanded={mode === 'play'}
                              aria-label={`Ver ${row.videoTitle ?? 'el video'} acá`}
                            >
                              <span className="thumb">
                                <img src={videoThumbnail(row.videoId)} alt="" loading="lazy" width="120" height="68" />
                                <span className="thumb-play">
                                  <PlayIcon />
                                </span>
                              </span>
                              <span className="video-text">
                                <span className="video-title">{row.videoTitle}</span>
                                {row.videoChannel && <span className="hint">{row.videoChannel}</span>}
                              </span>
                            </button>
                          ) : (
                            <span className="video-cell">
                              <span className="thumb thumb-empty" aria-hidden="true">
                                <SearchIcon />
                              </span>
                              <span className="hint">Sin resultado en YouTube</span>
                            </span>
                          )}
                        </td>
                        <td className="col-actions">
                          <div className="row-actions">
                            {actions(row)}
                            <a
                              href={row.searchUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="icon-link"
                              title="Buscar en YouTube"
                              aria-label={`Buscar ${song} en YouTube (pestaña nueva)`}
                            >
                              <SearchIcon />
                            </a>
                          </div>
                        </td>
                      </tr>
                      {mode && (
                        <tr className="expanded">
                          <td />
                          <td colSpan={3}>
                            {mode === 'play' && row.videoId ? (
                              <div className="expanded-body">
                                <VideoPlayer videoId={row.videoId} title={row.videoTitle ?? song} />
                                <div className="expanded-side">
                                  <p className="expanded-question">
                                    {row.kind === 'review'
                                      ? `¿Es la versión correcta de «${row.title}»?`
                                      : `Este es el video que no se pudo agregar para «${row.title}».`}
                                  </p>
                                  <div className="row">{actions(row)}</div>
                                  {row.videoUrl && (
                                    <a href={row.videoUrl} target="_blank" rel="noopener noreferrer">
                                      Abrir en YouTube
                                    </a>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <form
                                className="expanded-body"
                                onSubmit={(event) => {
                                  event.preventDefault();
                                  void submit(row);
                                }}
                              >
                                <div className="player-slot">
                                  {pastedId ? (
                                    <VideoPlayer videoId={pastedId} title="Video que pegaste" />
                                  ) : (
                                    <div className="player player-empty">
                                      <span>Pegá un link y vas a ver el video acá antes de agregarlo.</span>
                                    </div>
                                  )}
                                </div>
                                <div className="expanded-side">
                                  <label className="field">
                                    <span>Link del video para «{row.title}»</span>
                                    <input
                                      value={link}
                                      onChange={(event) => {
                                        setLink(event.target.value);
                                        setLinkError(null);
                                      }}
                                      placeholder="https://www.youtube.com/watch?v=…"
                                      autoFocus
                                      aria-invalid={linkError !== null}
                                    />
                                    <small>
                                      {row.kind === 'review'
                                        ? 'Se agrega este video y se saca el anterior de la playlist: unas 101 unidades de cuota.'
                                        : 'Se agrega este video a la playlist: 50 unidades de cuota, sin búsqueda.'}
                                    </small>
                                    {linkError && <small className="error">{linkError}</small>}
                                  </label>
                                  <div className="row">
                                    <button type="submit" className="button primary small" disabled={locked || !link.trim()}>
                                      {working ? 'Agregando…' : row.kind === 'review' ? 'Reemplazar video' : 'Agregar video'}
                                    </button>
                                    <button type="button" className="button quiet small" onClick={() => setOpen(null)}>
                                      Cancelar
                                    </button>
                                  </div>
                                </div>
                              </form>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button type="button" className="button" onClick={() => downloadCsv(job)}>
            Descargar CSV
          </button>
        </>
      )}
      {skipped > 0 && (
        <p className="hint">
          {skipped} {skipped === 1 ? 'elemento quedó' : 'elementos quedaron'} fuera porque no se pueden copiar: archivos
          locales, episodios de podcast o canciones no disponibles en Spotify.
        </p>
      )}
    </section>
  );
}
