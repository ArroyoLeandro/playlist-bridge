import { Fragment, useState } from 'react';
import type { TransferJob } from '../../core/model';
import { buildReport, failureReason, type ReportKind, type ReportRow, reportToCsv } from '../../core/report';
import { parseVideoId } from '../../core/review';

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
  const [editing, setEditing] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<ReviewFeedback | null>(null);

  // Rows can leave the list (approved, replaced); a stale selection must not approve them twice.
  const chosen = reviewIds.filter((id) => selected.has(id));
  const allChosen = reviewIds.length > 0 && chosen.length === reviewIds.length;
  const locked = disabled || working;

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  function approve(ids: string[]) {
    setFeedback(onApprove(ids));
    setSelected(new Set());
  }

  function openEditor(row: ReportRow) {
    setEditing(row.trackId);
    setLink('');
    setLinkError(null);
  }

  async function submit(row: ReportRow) {
    const videoId = parseVideoId(link);
    if (!videoId) {
      setLinkError('Ese link no es de un video de YouTube. Copialo desde la barra del navegador o desde «Compartir».');
      return;
    }
    setWorking(true);
    const result = await onUseVideo(row, videoId);
    setWorking(false);
    setFeedback(result);
    if (result.tone !== 'danger') setEditing(null);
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
            ya están en tu playlist, pero el video puede no ser la versión correcta; las otras no se agregaron.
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

          <div className="report-list" tabIndex={0} aria-label="Canciones para revisar">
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
                  <th scope="col">Estado</th>
                  <th scope="col">Canción</th>
                  <th scope="col">Video elegido</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const song = `${row.artist} – ${row.title}`;
                  const isEditing = editing === row.trackId;
                  return (
                    <Fragment key={row.trackId}>
                      <tr className={isEditing ? 'editing' : undefined}>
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
                          <span className={`tag tag-${row.kind}`}>{KIND_LABEL[row.kind]}</span>
                        </td>
                        <td>
                          {song}
                          {row.error && <small className="reason">{failureReason(row.error)}</small>}
                        </td>
                        <td>
                          {row.videoUrl ? (
                            <a href={row.videoUrl} target="_blank" rel="noopener noreferrer">
                              {row.videoTitle}
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          <div className="row-actions">
                            {row.kind === 'review' && (
                              <button
                                type="button"
                                className="button small"
                                onClick={() => approve([row.trackId])}
                                disabled={locked}
                              >
                                Está bien
                              </button>
                            )}
                            <button
                              type="button"
                              className="button small quiet"
                              onClick={() => (isEditing ? setEditing(null) : openEditor(row))}
                              disabled={locked}
                              aria-expanded={isEditing}
                            >
                              Usar otro video
                            </button>
                            <a href={row.searchUrl} target="_blank" rel="noopener noreferrer">
                              Buscar en YouTube
                            </a>
                          </div>
                        </td>
                      </tr>
                      {isEditing && (
                        <tr className="editor-row">
                          <td />
                          <td colSpan={4}>
                            <form
                              className="video-editor"
                              onSubmit={(event) => {
                                event.preventDefault();
                                void submit(row);
                              }}
                            >
                              <label className="field">
                                <span>Link del video para «{row.title}»</span>
                                <input
                                  value={link}
                                  onChange={(event) => setLink(event.target.value)}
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
                                <button type="button" className="button quiet small" onClick={() => setEditing(null)}>
                                  Cancelar
                                </button>
                              </div>
                            </form>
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
