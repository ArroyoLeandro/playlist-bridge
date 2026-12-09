import type { TransferJob } from '../../core/model';
import { buildReport, failureReason, type ReportKind, reportToCsv } from '../../core/report';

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

export function Report({ job }: { job: TransferJob }) {
  const rows = buildReport(job);
  const skipped = job.skipped.length;
  return (
    <section className="report" aria-labelledby="report-title">
      <h3 id="report-title">Para revisar a mano</h3>
      {rows.length === 0 ? (
        <p>Todas las canciones procesadas hasta ahora tienen una coincidencia segura.</p>
      ) : (
        <>
          <p>
            {rows.length} {rows.length === 1 ? 'canción necesita' : 'canciones necesitan'} una mirada: no
            aparecieron en YouTube o el video elegido puede no ser la versión correcta.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Estado</th>
                  <th scope="col">Canción</th>
                  <th scope="col">Video elegido</th>
                  <th scope="col">Buscar</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={index}>
                    <td>
                      <span className={`tag tag-${row.kind}`}>{KIND_LABEL[row.kind]}</span>
                    </td>
                    <td>
                      {row.artist} – {row.title}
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
                      <a href={row.searchUrl} target="_blank" rel="noopener noreferrer">
                        Buscar en YouTube
                      </a>
                    </td>
                  </tr>
                ))}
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
