import { useEffect, useMemo, useRef, useState } from 'react';
import { type Credentials, isValidGoogleClientId, isValidSpotifyClientId } from '../../adapters/storage/browserStores';
import { loadGis } from '../../adapters/youtube/auth';
import type { OwnPlaylist } from '../../adapters/youtube/target';
import { routePath } from '../../app/router';
import { createServices, credentialsStore, type Services } from '../../app/services';
import { QuotaExceededError } from '../../core/errors';
import { estimateTransfer } from '../../core/estimate';
import type { Privacy, SourcePlaylist, TransferJob } from '../../core/model';
import { DAILY_LIMITS } from '../../core/quota';
import {
  createJob,
  isFinished,
  runTransfer,
  searchQuery,
  type TransferOutcome,
  type TransferProgress,
} from '../../core/transfer';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { CredentialsForm } from '../components/CredentialsForm';
import { DayPlan } from '../components/DayPlan';
import { InternalLink } from '../components/Layout';
import { PlaylistPicker } from '../components/PlaylistPicker';
import { Report } from '../components/Report';
import { Stepper } from '../components/Stepper';
import { describeError } from '../errors';
import { formatCountdown, formatNumber, formatTime, quotaMessage, resetDay } from '../format';
import { firstStep, reachableSteps, type Step } from '../wizard';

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

  const wizard = { credentialsSaved: Boolean(services), spotifyConnected: spotifyState === 'connected', hasJob: Boolean(job) };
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

  async function connectYouTube() {
    if (!services) return;
    setConnectError(null);
    try {
      await services.youtubeAuth.connect();
    } catch (error) {
      const type = error instanceof Error ? error.message : '';
      setConnectError(
        type === 'popup_failed_to_open'
          ? 'El navegador bloqueó la ventana de Google. Permití ventanas emergentes para este sitio y volvé a intentarlo.'
          : type === 'popup_closed'
            ? 'Se cerró la ventana de Google antes de terminar.'
            : 'Google no entregó el permiso. Revisá que tu cuenta esté como usuario de prueba y que este origen esté autorizado (ver la guía).',
      );
    }
    refresh();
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
    setPickError(null);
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
    try {
      const { tracks, skipped } = await services.spotify.listTracks(playlist.id);
      // The user may have picked another playlist while this one loaded.
      if (request !== selectionRef.current) return;
      setJob(createJob(playlist, tracks, skipped, { title: playlist.name, privacy: 'private' }));
      openStep(4);
    } catch (error) {
      if (request === selectionRef.current) setPickError(describeError(error));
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
    setPickError(null);
    openStep(4);
  }

  async function loadOwnPlaylists() {
    if (!services) return;
    if (!services.quota.canAfford('listItems')) {
      setPickError(quotaMessage(services.quota.nextReset()));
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
        setPickError(quotaMessage(services.quota.nextReset()));
      } else {
        setPickError(describeError(error));
      }
    } finally {
      setBusy(null);
      refresh();
    }
  }

  async function start(options: { retryFailed?: boolean } = {}) {
    const jobToRun = job;
    if (!services || !jobToRun) return;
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
              <button type="button" className="button small" onClick={loadPlaylists} disabled={busy === 'playlists'}>
                {busy === 'playlists' ? 'Cargando…' : 'Actualizar lista'}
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

            {busy === 'playlists' && !playlists && <p className="hint" role="status">Cargando tus playlists…</p>}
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

        {step === 4 && job && plan && (
          <>
            <div className="panel-head">
              <h2 id="step-title" ref={headingRef} tabIndex={-1}>
                Revisá y empezá
              </h2>
              <p className="panel-lead">
                Elegí cómo se llama la playlist en YouTube y mirá cuántos días de cuota necesita.
              </p>
            </div>

            <div className="copy-layout">
              <div className="copy-main">
                <div className="source-card">
                  {selected?.id === job.sourcePlaylistId && selected.coverUrl ? (
                    <img src={selected.coverUrl} alt="" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="cover-placeholder" aria-hidden="true" />
                  )}
                  <div>
                    <span className="hint">Desde Spotify</span>
                    <strong>{job.sourcePlaylistName}</strong>
                    <span className="hint">
                      {formatNumber(job.tracks.length)} canciones
                      {started && ` · ${formatNumber(done)} procesadas`}
                    </span>
                  </div>
                </div>

                {started ? (
                  <p>
                    Se copia en tu playlist de YouTube «{job.targetTitle}» (
                    <a
                      href={`https://www.youtube.com/playlist?list=${job.targetPlaylistId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      abrir en YouTube
                    </a>
                    ).
                  </p>
                ) : (
                  <fieldset className="target-settings" disabled={running}>
                    <label className="field">
                      <span>Nombre de la playlist en YouTube</span>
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

                {youtubeState !== 'connected' && (
                  <div className="notice">
                    <p>
                      {youtubeState === 'expired'
                        ? 'La sesión de YouTube venció. Conectala otra vez para seguir.'
                        : started
                          ? 'Conectá YouTube para seguir la copia.'
                          : 'Conectá YouTube para empezar la copia.'}
                    </p>
                    <button type="button" className="button small" onClick={connectYouTube} disabled={gisState !== 'ready'}>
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
                        disabled={youtubeState !== 'connected' || pendingTracks.length === 0 || !job.targetTitle.trim()}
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

                {outcome && (
                  <p className={outcome.status === 'completed' ? 'notice success' : 'notice'} role="alert">
                    {outcomeMessage(outcome)}
                  </p>
                )}
              </div>

              <aside className="quota-card" aria-labelledby="quota-title">
                <h3 id="quota-title">Cuota de YouTube</h3>
                {resetAt && (
                  <div className="reset-clock" role="timer">
                    <span className="reset-label">Se renueva en</span>
                    <strong>{formatCountdown(resetAt.getTime() - Date.now())}</strong>
                    <span className="reset-label">
                      {resetDay(resetAt)} a las {formatTime(resetAt)}, hora de tu zona
                    </span>
                  </div>
                )}
                <p className="figures-caption">Esta playlist necesita</p>
                <dl className="figures">
                  <div>
                    <dt>Búsquedas</dt>
                    <dd>
                      {formatNumber(plan.searchesRequired)}
                      <small>quedan {formatNumber(remaining.search)} hoy</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Unidades</dt>
                    <dd>
                      {formatNumber(plan.unitsRequired)}
                      <small>quedan {formatNumber(remaining.units)} hoy</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Días</dt>
                    <dd>
                      {formatNumber(plan.tracksPerDay.length)}
                      <small>{plan.tracksPerDay.length === 1 ? 'hoy mismo' : 'retomás cada día'}</small>
                    </dd>
                  </div>
                </dl>
                <DayPlan tracksPerDay={plan.tracksPerDay} />
                <p className="hint">
                  YouTube da 100 búsquedas y 10.000 unidades por día; agregar un video cuesta 50. Todo se renueva a la
                  medianoche del Pacífico. La cuenta es de este navegador: si usaste tu proyecto de Google desde otro
                  lado, YouTube puede cortar antes.
                </p>
              </aside>
            </div>

            {started && <Report job={job} />}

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
