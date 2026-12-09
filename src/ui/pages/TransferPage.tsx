import { useEffect, useMemo, useRef, useState } from 'react';
import { type Credentials, isValidGoogleClientId, isValidSpotifyClientId } from '../../adapters/storage/browserStores';
import { loadGis } from '../../adapters/youtube/auth';
import type { OwnPlaylist } from '../../adapters/youtube/target';
import { routePath } from '../../app/router';
import { createServices, credentialsStore, type Services } from '../../app/services';
import { ApiError, QuotaExceededError } from '../../core/errors';
import { estimateTransfer } from '../../core/estimate';
import type { Privacy, SourcePlaylist, TransferJob } from '../../core/model';
import { DAILY_LIMITS } from '../../core/quota';
import { failureReason, type ReportRow } from '../../core/report';
import { approveMatches, type ReviewResult, type ReviewStop, useVideo } from '../../core/review';
import {
  createJob,
  isFinished,
  runTransfer,
  searchQuery,
  type TransferOutcome,
  type TransferProgress,
} from '../../core/transfer';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { QuotaSummary } from '../components/QuotaSummary';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { CredentialsForm } from '../components/CredentialsForm';
import { InternalLink } from '../components/Layout';
import { PlaylistPicker, PlaylistPickerSkeleton } from '../components/PlaylistPicker';
import { Report, type ReviewFeedback } from '../components/Report';
import { Stepper } from '../components/Stepper';
import { describeError } from '../errors';
import { formatNumber, quotaMessage, todayNote } from '../format';
import { firstStep, reachableSteps, type Step } from '../wizard';

/** Why the previous video could not be taken out, in a few words for the middle of a sentence. */
function stopReason(stop: ReviewStop): string {
  if (stop.status === 'quotaExhausted') return 'no quedaba cuota';
  if (stop.status === 'authRequired') return 'venció la sesión de YouTube';
  return 'YouTube devolvió un error';
}

/** The message after "Usar otro video", for the song in `row`. */
function reviewFeedback(result: ReviewResult, row: ReportRow): ReviewFeedback {
  switch (result.status) {
    case 'done':
      if (result.oldVideoLeft) {
        return {
          tone: 'info',
          text: `«${row.title}» ya tiene el video nuevo, pero el anterior quedó en la playlist porque ${stopReason(result.oldVideoLeft)}. Podés sacarlo a mano en YouTube.`,
        };
      }
      return {
        tone: 'success',
        text:
          row.kind === 'review'
            ? `Listo: «${row.title}» ahora usa el video que elegiste.`
            : `Listo: «${row.title}» se agregó a la playlist.`,
      };
    case 'quotaExhausted':
      return { tone: 'danger', text: quotaMessage(result.resetsAt) };
    case 'authRequired':
      return { tone: 'danger', text: 'La sesión de YouTube venció. Conectala otra vez con el botón de arriba y volvé a intentarlo.' };
    case 'busy':
      return { tone: 'danger', text: 'La copia de esta playlist está en marcha. Esperá a que termine y volvé a intentarlo.' };
    case 'error':
      return {
        tone: 'danger',
        text:
          result.error instanceof ApiError && result.error.itemLevel
            ? `${failureReason(result.error.reason)}. Probá con otro link.`
            : describeError(result.error),
      };
  }
}

/** A run of a day's quota takes a few minutes; renewing below this margin keeps it from losing the session halfway. */
const RENEW_BEFORE_MS = 15 * 60_000;

const PRIVACY_LABEL: Record<Privacy, string> = {
  private: 'Privada (solo vos)',
  unlisted: 'No listada (quien tenga el enlace)',
  public: 'Pública',
};

function outcomeMessage(outcome: TransferOutcome): string {
  switch (outcome.status) {
    case 'completed':
      return 'Copia terminada.';
    case 'quotaExhausted':
      return quotaMessage(outcome.resetsAt);
    case 'authRequired':
      return outcome.platform === 'youtube'
        ? 'La sesión de YouTube venció (dura una hora). Conectá YouTube otra vez y tocá «Continuar donde quedó». El progreso está guardado.'
        : 'La sesión de Spotify venció. Conectá Spotify otra vez.';
    case 'stopped':
      return 'Copia pausada. El progreso está guardado; seguí cuando quieras.';
    case 'busy':
      return 'Esta copia ya está en marcha en otra pestaña, o todavía se está deteniendo. Esperá unos segundos y volvé a intentarlo.';
    case 'error':
      return `La copia se detuvo. ${describeError(outcome.error)}`;
  }
}

export function TransferPage() {
  const store = useMemo(() => credentialsStore(), []);
  const [credentials, setCredentials] = useState<Credentials>(() => store.load());
  const credentialsOk =
    isValidSpotifyClientId(credentials.spotifyClientId) && isValidGoogleClientId(credentials.googleClientId);
  const services = useMemo<Services | null>(
    () => (credentialsOk ? createServices(credentials) : null),
    [credentials, credentialsOk],
  );

  // Re-render on demand: connection state and quota live in browser storage.
  const [, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);
  useEffect(() => {
    const timer = window.setInterval(refresh, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const [gisState, setGisState] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  useEffect(() => {
    if (!services) return;
    let cancelled = false;
    setGisState('loading');
    loadGis()
      .then((oauth2) => {
        if (cancelled) return;
        services.youtubeAuth.prepare(oauth2);
        setGisState('ready');
      })
      .catch(() => !cancelled && setGisState('failed'));
    return () => {
      cancelled = true;
    };
  }, [services]);

  const [connectError, setConnectError] = useState<string | null>(null);
  const [playlists, setPlaylists] = useState<SourcePlaylist[] | null>(null);
  const [selected, setSelected] = useState<SourcePlaylist | null>(null);
  const [job, setJob] = useState<TransferJob | null>(null);
  const [busy, setBusy] = useState<'playlists' | 'tracks' | 'ownPlaylists' | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  // Errors on the review step: reading the chosen playlist's songs, or listing the user's YouTube playlists.
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [ownPlaylists, setOwnPlaylists] = useState<OwnPlaylist[] | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<TransferProgress | null>(null);
  const [outcome, setOutcome] = useState<TransferOutcome | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const selectionRef = useRef(0);
  const tabId = useMemo(() => crypto.randomUUID(), []);
  // Leaving the page stops the run; its lock then frees the job for the next run.
  useEffect(() => () => abortRef.current?.abort(), []);

  const spotifyState = services?.spotifyAuth.state() ?? 'disconnected';
  const youtubeState = services?.youtubeAuth.state() ?? 'disconnected';
  const savedJobs = services?.progress.list() ?? [];

  // The review step opens as soon as a playlist is picked, while its songs are still loading.
  const reviewing = Boolean(job) || (selected !== null && (busy === 'tracks' || reviewError !== null));
  const wizard = { credentialsSaved: Boolean(services), spotifyConnected: spotifyState === 'connected', hasJob: reviewing };
  const reachable = reachableSteps(wizard);
  const [requestedStep, setRequestedStep] = useState<Step>(() => firstStep(wizard));
  // A step can stop being reachable (a session expires, a playlist is forgotten): fall back to the last open one.
  const step: Step = reachable.includes(requestedStep) ? requestedStep : (reachable[reachable.length - 1] ?? 1);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const movedRef = useRef(false);
  function openStep(next: Step) {
    movedRef.current = true;
    setRequestedStep(next);
  }
  useEffect(() => {
    if (!movedRef.current) return;
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);

  async function connectSpotify() {
    if (!services) return;
    window.location.assign(await services.spotifyAuth.authorizeUrl());
  }

  /** Opens Google's window; call it straight from a click, before any await, or the browser blocks it. */
  async function connectYouTube(): Promise<boolean> {
    if (!services) return false;
    setConnectError(null);
    try {
      await services.youtubeAuth.connect();
      return true;
    } catch (error) {
      const type = error instanceof Error ? error.message : '';
      setConnectError(
        type === 'popup_failed_to_open'
          ? 'El navegador bloqueó la ventana de Google. Permití ventanas emergentes para este sitio y volvé a intentarlo.'
          : type === 'popup_closed'
            ? 'Se cerró la ventana de Google antes de terminar.'
            : 'Google no entregó el permiso. Revisá que tu cuenta esté como usuario de prueba y que este origen esté autorizado (ver la guía).',
      );
      return false;
    } finally {
      refresh();
    }
  }

  async function loadPlaylists() {
    if (!services) return;
    setBusy('playlists');
    setPickError(null);
    try {
      setPlaylists(await services.spotify.listPlaylists());
    } catch (error) {
      setPickError(describeError(error));
    } finally {
      setBusy(null);
      refresh();
    }
  }

  async function selectPlaylist(playlist: SourcePlaylist) {
    if (!services || running) return;
    const request = ++selectionRef.current;
    setSelected(playlist);
    setOutcome(null);
    setProgress(null);
    setReviewError(null);
    setOwnPlaylists(null);
    const saved = services.progress.load(playlist.id);
    if (saved) {
      setJob(saved);
      setBusy(null);
      openStep(4);
      return;
    }
    setJob(null);
    setBusy('tracks');
    openStep(4);
    try {
      const { tracks, skipped } = await services.spotify.listTracks(playlist.id);
      // The user may have picked another playlist while this one loaded.
      if (request !== selectionRef.current) return;
      setJob(createJob(playlist, tracks, skipped, { title: playlist.name, privacy: 'private' }));
    } catch (error) {
      if (request === selectionRef.current) setReviewError(describeError(error));
    } finally {
      if (request === selectionRef.current) setBusy(null);
    }
  }

  function resumeSaved(saved: TransferJob) {
    selectionRef.current += 1;
    setBusy(null);
    setSelected(null);
    setJob(saved);
    setOutcome(null);
    setProgress(null);
    setOwnPlaylists(null);
    setReviewError(null);
    openStep(4);
  }

  async function loadOwnPlaylists() {
    if (!services) return;
    setReviewError(null);
    if (!services.quota.canAfford('listItems')) {
      setReviewError(quotaMessage(services.quota.nextReset()));
      return;
    }
    setBusy('ownPlaylists');
    try {
      services.quota.spend('listItems');
      const { playlists: found, pages } = await services.youtube.listOwnPlaylists();
      for (let page = 1; page < pages; page++) services.quota.spend('listItems');
      setOwnPlaylists(found);
    } catch (error) {
      if (error instanceof QuotaExceededError) {
        services.quota.markExhausted(error.bucket);
        setReviewError(quotaMessage(services.quota.nextReset()));
      } else {
        setReviewError(describeError(error));
      }
    } finally {
      setBusy(null);
      refresh();
    }
  }

  async function start(options: { retryFailed?: boolean } = {}) {
    const jobToRun = job;
    if (!services || !jobToRun) return;
    // Google gives no refresh token: renew inside this click when the session would end during the run.
    if (services.youtubeAuth.expiresWithin(RENEW_BEFORE_MS) && !(await connectYouTube())) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setOutcome(null);
    try {
      const result = await runTransfer(jobToRun, {
        target: services.youtube,
        quota: services.quota,
        progress: services.progress,
        cache: services.cache,
        lock: services.lockFor(jobToRun.sourcePlaylistId, tabId),
        retryFailed: options.retryFailed,
        signal: controller.signal,
        onProgress: (p) => {
          setProgress(p);
          refresh();
        },
      });
      setJob({ ...result.job });
      setOutcome(result);
    } catch (error) {
      setOutcome({ job: jobToRun, status: 'error', error });
    } finally {
      setRunning(false);
      refresh();
    }
  }

  const expiredMidCopy = outcome?.status === 'authRequired' && outcome.platform === 'youtube';
  /** After the session ran out mid-copy, connecting again picks the copy up where it stopped. */
  async function reconnect() {
    const resume = expiredMidCopy;
    if ((await connectYouTube()) && resume) await start();
  }

  /** Approves "Revisar" rows on the saved copy of the job; the run lock keeps another tab's copy from overwriting it. */
  function approveReview(trackIds: string[]): ReviewFeedback {
    if (!services || !job) return { tone: 'danger', text: 'No hay una copia abierta.' };
    const lock = services.lockFor(job.sourcePlaylistId, tabId);
    if (!lock.acquire()) {
      return { tone: 'danger', text: 'La copia de esta playlist está en marcha. Esperá a que termine y volvé a intentarlo.' };
    }
    try {
      const updated = approveMatches(services.progress.load(job.sourcePlaylistId) ?? job, trackIds);
      services.progress.save(updated);
      setJob(updated);
    } finally {
      lock.release();
    }
    return {
      tone: 'success',
      text: trackIds.length === 1 ? 'Listo: la canción quedó aprobada.' : `Listo: ${trackIds.length} canciones quedaron aprobadas.`,
    };
  }

  /** "Usar otro video": runs from the form's submit, so a renewal popup still counts as part of the click. */
  async function replaceVideo(row: ReportRow, videoId: string): Promise<ReviewFeedback> {
    if (!services || !job) return { tone: 'danger', text: 'No hay una copia abierta.' };
    if (services.youtubeAuth.expiresWithin(2 * 60_000) && !(await connectYouTube())) {
      return { tone: 'danger', text: 'Hace falta conectar YouTube para agregar el video.' };
    }
    const result = await useVideo(job, row.trackId, videoId, {
      target: services.youtube,
      quota: services.quota,
      progress: services.progress,
      lock: services.lockFor(job.sourcePlaylistId, tabId),
    });
    setJob({ ...result.job });
    refresh();
    return reviewFeedback(result, row);
  }

  const [forgetting, setForgetting] = useState<TransferJob | null>(null);
  function forget(saved: TransferJob) {
    if (!services) return;
    services.progress.remove(saved.sourcePlaylistId);
    if (job?.sourcePlaylistId === saved.sourcePlaylistId) setJob(null);
    setForgetting(null);
    refresh();
  }

  const pendingTracks = job ? job.tracks.filter((t) => !isFinished(t)) : [];
  const failedCount = job ? job.tracks.filter((t) => t.status === 'failed').length : 0;
  const cachedSearches = services
    ? pendingTracks.filter((t) => t.match || services.cache.get(searchQuery(t.track)) !== undefined).length
    : 0;
  const remaining = services
    ? { search: services.quota.remaining('search'), units: services.quota.remaining('units') }
    : { ...DAILY_LIMITS };
  const plan = job
    ? estimateTransfer(pendingTracks.length, remaining, {
        playlistExists: Boolean(job.targetPlaylistId),
        cachedSearches,
      })
    : null;
  const started = Boolean(job?.targetPlaylistId);
  const resetAt = services ? services.quota.nextReset() : null;
  const done = job ? job.tracks.length - pendingTracks.length : 0;
  // The cover comes from the list the user picked from, so it is missing when resuming a saved copy.
  const sourceCover = selected && (!job || selected.id === job.sourcePlaylistId) ? selected.coverUrl : null;

  const doneSteps: Step[] = [];
  if (services) doneSteps.push(1);
  if (spotifyState === 'connected' && youtubeState === 'connected') doneSteps.push(2);
  if (job) doneSteps.push(3);
  if (job && started && pendingTracks.length === 0) doneSteps.push(4);

  // Opening the playlist step loads the list once, so nobody has to press a button to see it.
  useEffect(() => {
    if (step === 3 && playlists === null && spotifyState === 'connected' && busy === null) void loadPlaylists();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const youtubeButton =
    gisState === 'loading' ? 'Cargando Google…' : youtubeState === 'connected' ? 'Volver a conectar' : 'Conectar YouTube';

  return (
    <div className="copy-page">
      <header className="page-head">
        <h1>Pasar una playlist a YouTube</h1>
        <Stepper current={step} reachable={reachable} done={doneSteps} onOpen={openStep} />
      </header>

      <section className="panel" aria-labelledby="step-title">
        {step === 1 && (
          <>
            <div className="panel-head">
              <h2 id="step-title" ref={headingRef} tabIndex={-1}>
                Tus credenciales
              </h2>
              <p className="panel-lead">
                Los identificadores de tus propias apps de Spotify y de Google. Si todavía no las tenés, seguí la{' '}
                <InternalLink to={routePath.guide}>guía de configuración</InternalLink>: lleva unos 15 minutos y se hace
                una sola vez.
              </p>
            </div>
            <CredentialsForm
              initial={credentials}
              onSave={(next) => {
                store.save(next);
                setCredentials(store.load());
                openStep(2);
              }}
            />
          </>
        )}

        {step === 2 && (
          <>
            <div className="panel-head">
              <h2 id="step-title" ref={headingRef} tabIndex={-1}>
                Conectá tus cuentas
              </h2>
              <p className="panel-lead">
                Spotify para leer tus playlists y YouTube para crear la copia. Los permisos quedan en esta pestaña.
              </p>
            </div>
            <div className="connect-grid">
              <article className="connect-card">
                <div className="connect-top">
                  <h3>Spotify</h3>
                  <ConnectionBadge state={spotifyState} />
                </div>
                <p className="hint">Lee tus playlists y sus canciones. No cambia nada en tu cuenta de Spotify.</p>
                <button
                  type="button"
                  className={spotifyState === 'connected' ? 'button' : 'button primary'}
                  onClick={connectSpotify}
                >
                  {spotifyState === 'connected' ? 'Volver a conectar' : 'Conectar Spotify'}
                </button>
              </article>
              <article className="connect-card">
                <div className="connect-top">
                  <h3>YouTube</h3>
                  <ConnectionBadge state={youtubeState} />
                </div>
                <p className="hint">Crea la playlist y le agrega los videos. La sesión dura una hora.</p>
                <button
                  type="button"
                  className={youtubeState === 'connected' ? 'button' : 'button primary'}
                  onClick={connectYouTube}
                  disabled={gisState !== 'ready'}
                >
                  {youtubeButton}
                </button>
              </article>
            </div>
            {gisState === 'failed' && (
              <p className="error">
                No se pudo cargar el inicio de sesión de Google. Revisá que ninguna extensión bloquee accounts.google.com y
                recargá la página.
              </p>
            )}
            {connectError && <p className="error">{connectError}</p>}
            <p className="hint">
              Al conectar YouTube, Google muestra «Google no ha verificado esta aplicación». Es esperable: la app es tuya
              y está en modo de prueba. Elegí «Continuar».
            </p>
            <div className="panel-actions">
              <button type="button" className="button quiet" onClick={() => openStep(1)}>
                Atrás
              </button>
              <button
                type="button"
                className="button primary"
                onClick={() => openStep(3)}
                disabled={spotifyState !== 'connected'}
              >
                Siguiente: elegir playlist
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div className="panel-head with-tool">
              <div>
                <h2 id="step-title" ref={headingRef} tabIndex={-1}>
                  Elegí una playlist
                </h2>
                <p className="panel-lead">
                  Spotify solo entrega las canciones de las playlists que creaste vos. Las de otras personas aparecen en la
                  lista, pero no se pueden copiar.
                </p>
              </div>
              <button
                type="button"
                className="button small"
                onClick={loadPlaylists}
                disabled={busy === 'playlists'}
                aria-busy={busy === 'playlists'}
              >
                <span className="button-label">Actualizar lista</span>
                {busy === 'playlists' && <span className="spinner button-spinner" aria-hidden="true" />}
              </button>
            </div>

            {savedJobs.length > 0 && (
              <div className="saved-jobs">
                <h3>Copias empezadas en este navegador</h3>
                <ul>
                  {savedJobs.map((saved) => {
                    const finished = saved.tracks.filter(isFinished).length;
                    const total = saved.tracks.length;
                    return (
                      <li key={saved.sourcePlaylistId}>
                        <span className="saved-name">
                          <strong>{saved.sourcePlaylistName}</strong>
                          <span className="hint">
                            {finished === total ? 'Terminada' : `${formatNumber(finished)} de ${formatNumber(total)} procesadas`}
                          </span>
                        </span>
                        <progress max={total} value={finished} aria-hidden="true" />
                        <button type="button" className="button small" onClick={() => resumeSaved(saved)} disabled={running}>
                          {finished === total ? 'Ver resultado' : 'Seguir'}
                        </button>
                        <button type="button" className="button small quiet" onClick={() => setForgetting(saved)} disabled={running}>
                          Olvidar
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {!playlists && !pickError && <PlaylistPickerSkeleton />}
            {pickError && (
              <p className="notice danger" role="alert">
                {pickError}
              </p>
            )}
            {playlists && (
              <PlaylistPicker
                playlists={playlists}
                selectedId={selected?.id ?? null}
                loadingId={busy === 'tracks' ? (selected?.id ?? null) : null}
                onSelect={selectPlaylist}
              />
            )}
            <div className="panel-actions">
              <button type="button" className="button quiet" onClick={() => openStep(2)}>
                Atrás
              </button>
              {job && (
                <button type="button" className="button primary" onClick={() => openStep(4)}>
                  Siguiente: revisar la copia
                </button>
              )}
            </div>
          </>
        )}

        {step === 4 && (job || selected) && (
          <>
            <div className="panel-head">
              <h2 id="step-title" ref={headingRef} tabIndex={-1}>
                Revisá y empezá
              </h2>
              <p className="panel-lead" aria-live="polite">
                {job
                  ? 'Elegí cómo se llama la playlist en YouTube y mirá cuántos días de cuota necesita.'
                  : reviewError
                    ? 'No se pudieron leer las canciones de Spotify.'
                    : `Leyendo las ${formatNumber(selected?.trackCount ?? 0)} canciones de «${selected?.name ?? ''}» en Spotify. Tarda unos segundos.`}
              </p>
            </div>

            {reviewError && (
              <div className="notice danger" role="alert">
                <p>{reviewError}</p>
                {!job && selected && (
                  <div className="row">
                    <button type="button" className="button small" onClick={() => selectPlaylist(selected)}>
                      Reintentar
                    </button>
                    <button type="button" className="button small quiet" onClick={() => openStep(3)}>
                      Elegir otra playlist
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="route">
              <div className="route-end">
                <span className="route-label">Desde Spotify</span>
                <div className="source">
                  {sourceCover ? (
                    <img src={sourceCover} alt="" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="cover-placeholder" aria-hidden="true" />
                  )}
                  <div>
                    <strong>{job?.sourcePlaylistName ?? selected?.name}</strong>
                    <span className="hint">
                      {job
                        ? `${formatNumber(job.tracks.length)} canciones${started ? ` · ${formatNumber(done)} procesadas` : ''}`
                        : `${formatNumber(selected?.trackCount ?? 0)} canciones`}
                    </span>
                    {!job && busy === 'tracks' && (
                      <span className="loading-note">
                        <span className="spinner" aria-hidden="true" />
                        Leyendo canciones…
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <span className="route-arrow" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </span>

              <div className="route-end">
                <span className="route-label">En YouTube</span>
                {!job ? (
                  <div className="target-fields" aria-hidden="true">
                    <div>
                      <span className="skeleton skeleton-label" />
                      <span className="skeleton skeleton-input" />
                    </div>
                    <div>
                      <span className="skeleton skeleton-label" />
                      <span className="skeleton skeleton-input" />
                    </div>
                    <span className="skeleton skeleton-line" />
                  </div>
                ) : started ? (
                  <div className="target-started">
                    <strong>{job.targetTitle}</strong>
                    <span className="hint">{PRIVACY_LABEL[job.privacy]}</span>
                    <a
                      href={`https://www.youtube.com/playlist?list=${job.targetPlaylistId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Abrir en YouTube
                    </a>
                  </div>
                ) : (
                  <fieldset className="target-settings" disabled={running}>
                    <div className="target-fields">
                      <label className="field">
                        <span>Nombre</span>
                        <input
                          value={job.targetTitle}
                          maxLength={150}
                          onChange={(event) => setJob({ ...job, targetTitle: event.target.value })}
                        />
                      </label>
                      <label className="field">
                        <span>Privacidad</span>
                        <select
                          value={job.privacy}
                          onChange={(event) => setJob({ ...job, privacy: event.target.value as Privacy })}
                        >
                          {(Object.keys(PRIVACY_LABEL) as Privacy[]).map((privacy) => (
                            <option key={privacy} value={privacy}>
                              {PRIVACY_LABEL[privacy]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <details className="existing">
                      <summary>¿Ya empezaste esta copia en otro navegador?</summary>
                      <p className="hint">
                        Elegí la playlist de YouTube donde quedó. Antes de seguir, la página lee lo que ya tiene (1 unidad
                        cada 50 videos) y no vuelve a agregar esas canciones.
                      </p>
                      {ownPlaylists === null ? (
                        <button
                          type="button"
                          className="button small"
                          onClick={loadOwnPlaylists}
                          disabled={youtubeState !== 'connected' || busy === 'ownPlaylists'}
                        >
                          {busy === 'ownPlaylists' ? 'Cargando…' : 'Ver mis playlists de YouTube (1 unidad)'}
                        </button>
                      ) : (
                        <select
                          aria-label="Playlist de YouTube existente"
                          defaultValue=""
                          onChange={(event) => {
                            const chosen = ownPlaylists.find((p) => p.id === event.target.value);
                            if (chosen) setJob({ ...job, targetPlaylistId: chosen.id, targetTitle: chosen.title });
                          }}
                        >
                          <option value="" disabled>
                            Elegí una playlist
                          </option>
                          {ownPlaylists.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title} ({p.itemCount} videos)
                            </option>
                          ))}
                        </select>
                      )}
                    </details>
                  </fieldset>
                )}
              </div>
            </div>

            {resetAt && <QuotaSummary resetAt={resetAt} needs={plan} remaining={remaining} />}

            <div className="launch">
              {youtubeState !== 'connected' && (
                <div className="notice">
                  <p>
                    {expiredMidCopy
                      ? 'La sesión de YouTube venció a mitad de la copia (dura una hora). Conectala otra vez y la copia sigue sola desde donde quedó.'
                      : youtubeState === 'expired'
                      ? 'La sesión de YouTube venció. Conectala otra vez para seguir.'
                      : started
                        ? 'Conectá YouTube para seguir la copia.'
                        : 'Conectá YouTube para empezar la copia.'}
                  </p>
                  <button type="button" className="button small" onClick={reconnect} disabled={gisState !== 'ready'}>
                    {youtubeButton}
                  </button>
                </div>
              )}
              {connectError && <p className="error">{connectError}</p>}

              <div className="row">
                {running ? (
                  <button type="button" className="button big" onClick={() => abortRef.current?.abort()}>
                    Pausar
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="button primary big"
                      onClick={() => start()}
                      disabled={
                        !job || youtubeState !== 'connected' || pendingTracks.length === 0 || !job.targetTitle.trim()
                      }
                    >
                      {started ? 'Continuar donde quedó' : 'Pasar a YouTube'}
                    </button>
                    {failedCount > 0 && (
                      <button
                        type="button"
                        className="button big"
                        onClick={() => start({ retryFailed: true })}
                        disabled={youtubeState !== 'connected'}
                      >
                        Reintentar las que fallaron ({failedCount})
                      </button>
                    )}
                    {plan && pendingTracks.length > 0 && <p className="hint launch-note">{todayNote(plan.tracksPerDay)}</p>}
                  </>
                )}
              </div>

              {progress && (
                <div className="progress" role="status" aria-live="polite">
                  <progress max={progress.total} value={progress.done} />
                  <p>
                    {formatNumber(progress.done)} de {formatNumber(progress.total)}
                    {running && progress.current && (
                      <>
                        {' '}
                        · ahora: <strong>{progress.current.artists[0]} – {progress.current.title}</strong>
                      </>
                    )}
                  </p>
                </div>
              )}

              {outcome && !(expiredMidCopy && youtubeState !== 'connected') && (
                <p className={outcome.status === 'completed' ? 'notice success' : 'notice'} role="alert">
                  {outcomeMessage(outcome)}
                </p>
              )}
            </div>

            {job && started && (
              <Report job={job} disabled={running} onApprove={approveReview} onUseVideo={replaceVideo} />
            )}

            <div className="panel-actions">
              <button type="button" className="button quiet" onClick={() => openStep(3)} disabled={running}>
                Atrás: elegir otra playlist
              </button>
            </div>
          </>
        )}
      </section>

      <ConfirmDialog
        open={forgetting !== null}
        title={`¿Olvidar «${forgetting?.sourcePlaylistName ?? ''}»?`}
        confirmLabel="Olvidar"
        onConfirm={() => forgetting && forget(forgetting)}
        onCancel={() => setForgetting(null)}
      >
        <p>
          Se borra el progreso guardado de esta copia. La playlist de YouTube no se toca: si la volvés a pasar, la página
          crea una playlist nueva.
        </p>
      </ConfirmDialog>
    </div>
  );
}
