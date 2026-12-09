import { useEffect, useMemo, useRef, useState } from 'react';
import { type Credentials, isValidGoogleClientId, isValidSpotifyClientId } from '../../adapters/storage/browserStores';
import { loadGis } from '../../adapters/youtube/auth';
import type { OwnPlaylist } from '../../adapters/youtube/target';
import { createServices, credentialsStore, type Services } from '../../app/services';
import { ApiError, AuthRequiredError } from '../../core/errors';
import { estimateTransfer } from '../../core/estimate';
import type { Privacy, SourcePlaylist, TransferJob } from '../../core/model';
import { DAILY_LIMITS } from '../../core/quota';
import { createJob, runTransfer, searchQuery, type TransferOutcome, type TransferProgress } from '../../core/transfer';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { CredentialsForm } from '../components/CredentialsForm';
import { DayPlan } from '../components/DayPlan';
import { PlaylistPicker } from '../components/PlaylistPicker';
import { Report } from '../components/Report';
import { formatNumber, quotaMessage } from '../format';

const PRIVACY_LABEL: Record<Privacy, string> = {
  private: 'Privada (solo tú)',
  unlisted: 'No listada (quien tenga el enlace)',
  public: 'Pública',
};

/** Turns a failure into a sentence that says what happened and what to do. */
export function describeError(error: unknown): string {
  if (error instanceof AuthRequiredError) {
    return error.platform === 'spotify'
      ? 'La sesión de Spotify venció. Conecta Spotify otra vez.'
      : 'La sesión de YouTube venció (dura una hora). Conecta YouTube otra vez.';
  }
  if (error instanceof ApiError) {
    switch (error.reason) {
      case 'playlistNotReadable':
        return 'Spotify no deja leer esta playlist. Una app en modo de desarrollo solo puede leer las playlists que creaste tú. Para copiar una ajena, crea una playlist propia en Spotify, agrégale esas canciones y elígela aquí.';
      case 'playlistNotFound':
        return 'Spotify no entrega las canciones de esta playlist. Las playlists hechas por Spotify (editoriales o generadas, como Descubrimiento semanal) no están disponibles para apps en modo de desarrollo. Copia sus canciones a una playlist propia y elígela aquí.';
      case 'userNotRegistered':
        return 'Tu cuenta de Spotify no está registrada en tu app. En developer.spotify.com abre la app, entra en User Management y agrega el correo de tu cuenta de Spotify.';
      case 'spotifyQuotaExceeded':
        return 'Tu cuenta de desarrollador de Spotify llegó a su límite de uso. Vuelve a intentarlo en unas horas.';
      default:
        return `La API respondió con un error (${error.status}, ${error.reason}). Vuelve a intentarlo; si se repite, revisa la configuración en la guía.`;
    }
  }
  if (error instanceof TypeError) {
    return 'No hubo respuesta del servidor. Revisa tu conexión a internet y vuelve a intentarlo.';
  }
  return error instanceof Error ? error.message : String(error);
}

function outcomeMessage(outcome: TransferOutcome): string {
  switch (outcome.status) {
    case 'completed':
      return 'Copia terminada.';
    case 'quotaExhausted':
      return quotaMessage(outcome.resetsAt);
    case 'authRequired':
      return outcome.platform === 'youtube'
        ? 'La sesión de YouTube venció (dura una hora). Conecta YouTube otra vez y pulsa «Seguir copiando». El progreso está guardado.'
        : 'La sesión de Spotify venció. Conecta Spotify otra vez.';
    case 'stopped':
      return 'Copia pausada. El progreso está guardado; sigue cuando quieras.';
    case 'error':
      return `La copia se cortó: ${outcome.message}. El progreso está guardado; vuelve a intentarlo.`;
  }
}

export function HomePage() {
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

  const spotifyState = services?.spotifyAuth.state() ?? 'disconnected';
  const youtubeState = services?.youtubeAuth.state() ?? 'disconnected';
  const savedJobs = services?.progress.list() ?? [];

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
          ? 'El navegador bloqueó la ventana de Google. Permite ventanas emergentes para este sitio y vuelve a intentarlo.'
          : type === 'popup_closed'
            ? 'Se cerró la ventana de Google antes de terminar.'
            : 'Google no entregó el permiso. Revisa que tu cuenta esté como usuario de prueba y que este origen esté autorizado (ver la guía).',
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
    setSelected(playlist);
    setOutcome(null);
    setProgress(null);
    setPickError(null);
    setOwnPlaylists(null);
    const saved = services.progress.load(playlist.id);
    if (saved) {
      setJob(saved);
      return;
    }
    setJob(null);
    setBusy('tracks');
    try {
      const { tracks, skipped } = await services.spotify.listTracks(playlist.id);
      setJob(createJob(playlist, tracks, skipped, { title: playlist.name, privacy: 'private' }));
    } catch (error) {
      setPickError(describeError(error));
    } finally {
      setBusy(null);
    }
  }

  function resumeSaved(saved: TransferJob) {
    setSelected(null);
    setJob(saved);
    setOutcome(null);
    setProgress(null);
    setOwnPlaylists(null);
    setPickError(null);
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
      setOwnPlaylists(await services.youtube.listOwnPlaylists());
    } catch (error) {
      setPickError(describeError(error));
    } finally {
      setBusy(null);
      refresh();
    }
  }

  async function start() {
    if (!services || !job) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setOutcome(null);
    services.progress.save(job);
    const result = await runTransfer(job, {
      target: services.youtube,
      quota: services.quota,
      progress: services.progress,
      cache: services.cache,
      signal: controller.signal,
      onProgress: (p) => {
        setProgress(p);
        refresh();
      },
    });
    setJob({ ...result.job });
    setOutcome(result);
    setRunning(false);
    refresh();
  }

  function forget(saved: TransferJob) {
    if (!services) return;
    if (!window.confirm(`¿Olvidar el progreso de «${saved.sourcePlaylistName}»? La playlist de YouTube no se borra.`)) return;
    services.progress.remove(saved.sourcePlaylistId);
    if (job?.sourcePlaylistId === saved.sourcePlaylistId) setJob(null);
    refresh();
  }

  const pendingTracks = job ? job.tracks.filter((t) => t.status === 'pending' || t.status === 'matched') : [];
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
  const done = job ? job.tracks.length - pendingTracks.length : 0;

  return (
    <div className="home">
      <section className="intro">
        <h1>Copia una playlist de Spotify a YouTube, desde tu navegador.</h1>
        <p>
          Pegas los identificadores de tus propias apps de Spotify y de Google, eliges una playlist y esta página la
          copia a una playlist nueva de YouTube. Los datos van de tu navegador a Spotify y a Google, sin pasar por
          ningún otro servidor.
        </p>
      </section>

      <ol className="steps">
        <li className="step">
          <h2>Tus credenciales</h2>
          <CredentialsForm
            initial={credentials}
            onSave={(next) => {
              store.save(next);
              setCredentials(store.load());
            }}
          />
        </li>

        <li className="step" aria-disabled={!services}>
          <h2>Conectar cuentas</h2>
          {!services ? (
            <p className="hint">Guarda tus dos Client IDs para conectar las cuentas.</p>
          ) : (
            <>
              <div className="connections">
                <div className="connection">
                  <span className="connection-name">Spotify</span>
                  <ConnectionBadge state={spotifyState} />
                  <button type="button" className="button" onClick={connectSpotify}>
                    {spotifyState === 'connected' ? 'Volver a conectar' : 'Conectar Spotify'}
                  </button>
                </div>
                <div className="connection">
                  <span className="connection-name">YouTube</span>
                  <ConnectionBadge state={youtubeState} />
                  <button
                    type="button"
                    className="button"
                    onClick={connectYouTube}
                    disabled={gisState !== 'ready'}
                  >
                    {gisState === 'loading'
                      ? 'Cargando Google…'
                      : youtubeState === 'connected'
                        ? 'Volver a conectar'
                        : 'Conectar YouTube'}
                  </button>
                </div>
              </div>
              {gisState === 'failed' && (
                <p className="error">
                  No se pudo cargar el inicio de sesión de Google. Revisa que ninguna extensión bloquee
                  accounts.google.com y recarga la página.
                </p>
              )}
              {connectError && <p className="error">{connectError}</p>}
              <p className="hint">
                Google mostrará el aviso «Google no verificó esta app». Es esperable: la app es tuya y está en modo de
                prueba. Elige «Continuar».
              </p>
            </>
          )}
        </li>

        <li className="step" aria-disabled={spotifyState !== 'connected'}>
          <h2>Elegir playlist</h2>
          {savedJobs.length > 0 && (
            <div className="saved-jobs">
              <h3>Copias en curso en este navegador</h3>
              <ul>
                {savedJobs.map((saved) => {
                  const finished = saved.tracks.filter((t) => !['pending', 'matched'].includes(t.status)).length;
                  return (
                    <li key={saved.sourcePlaylistId}>
                      <span>
                        <strong>{saved.sourcePlaylistName}</strong> · {finished} de {saved.tracks.length}
                      </span>
                      <button type="button" className="button small" onClick={() => resumeSaved(saved)} disabled={running}>
                        Abrir
                      </button>
                      <button type="button" className="button small quiet" onClick={() => forget(saved)} disabled={running}>
                        Olvidar
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {spotifyState !== 'connected' ? (
            <p className="hint">Conecta Spotify para ver tus playlists.</p>
          ) : (
            <>
              <button type="button" className="button" onClick={loadPlaylists} disabled={busy === 'playlists'}>
                {busy === 'playlists' ? 'Cargando…' : playlists ? 'Actualizar lista' : 'Cargar mis playlists'}
              </button>
              <p className="hint">
                Spotify solo entrega las canciones de las playlists que creaste tú. Las de otras personas y las de
                Spotify aparecen en la lista, pero no se pueden copiar.
              </p>
              {playlists && (
                <PlaylistPicker playlists={playlists} selectedId={selected?.id ?? null} onSelect={selectPlaylist} />
              )}
            </>
          )}
          {busy === 'tracks' && <p role="status">Leyendo las canciones de «{selected?.name}»…</p>}
          {pickError && (
            <p className="error" role="alert">
              {pickError}
            </p>
          )}
        </li>

        <li className="step" aria-disabled={!job}>
          <h2>Revisar y copiar</h2>
          {!job || !plan ? (
            <p className="hint">Elige una playlist para ver cuánto tarda la copia.</p>
          ) : (
            <div className="preview">
              <dl className="figures">
                <div>
                  <dt>Canciones</dt>
                  <dd>
                    {formatNumber(job.tracks.length)}
                    {started && <small> ({formatNumber(done)} procesadas)</small>}
                  </dd>
                </div>
                <div>
                  <dt>Búsquedas necesarias</dt>
                  <dd>{formatNumber(plan.searchesRequired)}</dd>
                </div>
                <div>
                  <dt>Unidades necesarias</dt>
                  <dd>{formatNumber(plan.unitsRequired)}</dd>
                </div>
                <div>
                  <dt>Días estimados</dt>
                  <dd>{formatNumber(plan.tracksPerDay.length)}</dd>
                </div>
                <div>
                  <dt>Te quedan hoy en este navegador</dt>
                  <dd>
                    {formatNumber(remaining.search)} búsquedas · {formatNumber(remaining.units)} unidades
                  </dd>
                </div>
              </dl>
              <p className="hint">
                YouTube da por día 100 búsquedas y 10.000 unidades para el resto (agregar un video cuesta 50). La cuota
                se renueva a la medianoche del Pacífico. Esta cuenta es local: si usaste tu proyecto de Google desde
                otro lado, YouTube puede cortar antes.
              </p>
              <DayPlan tracksPerDay={plan.tracksPerDay} />

              {started ? (
                <p>
                  Se copia en tu playlist de YouTube «{job.targetTitle}»{' '}
                  (<a href={`https://www.youtube.com/playlist?list=${job.targetPlaylistId}`} target="_blank" rel="noopener noreferrer">
                    abrir en YouTube
                  </a>
                  ).
                </p>
              ) : (
                <div className="target-settings">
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
                      Elige la playlist de YouTube donde quedó. Antes de seguir, la página lee lo que ya tiene (1
                      unidad cada 50 videos) y no vuelve a agregar esas canciones.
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
                          Elige una playlist
                        </option>
                        {ownPlaylists.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title} ({p.itemCount} videos)
                          </option>
                        ))}
                      </select>
                    )}
                  </details>
                </div>
              )}

              {youtubeState !== 'connected' && (
                <p className="hint">Conecta YouTube para empezar la copia.</p>
              )}
              <div className="row">
                {running ? (
                  <button type="button" className="button" onClick={() => abortRef.current?.abort()}>
                    Pausar
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button primary"
                    onClick={start}
                    disabled={youtubeState !== 'connected' || pendingTracks.length === 0 || !job.targetTitle.trim()}
                  >
                    {started ? 'Seguir copiando' : 'Copiar a YouTube'}
                  </button>
                )}
              </div>

              {(running || progress) && progress && (
                <div className="progress" role="status" aria-live="polite">
                  <progress max={progress.total} value={progress.done} />
                  <p>
                    {formatNumber(progress.done)} de {formatNumber(progress.total)}
                    {running && progress.current && (
                      <>
                        {' '}· ahora: <strong>{progress.current.artists[0]} – {progress.current.title}</strong>
                      </>
                    )}
                  </p>
                  {services && (
                    <p className="hint">
                      Usado hoy: {formatNumber(services.quota.used('search'))} de {DAILY_LIMITS.search} búsquedas y{' '}
                      {formatNumber(services.quota.used('units'))} de {formatNumber(DAILY_LIMITS.units)} unidades.
                    </p>
                  )}
                </div>
              )}

              {outcome && (
                <p className={outcome.status === 'completed' ? 'notice success' : 'notice'} role="alert">
                  {outcomeMessage(outcome)}
                </p>
              )}

              {started && <Report job={job} />}
            </div>
          )}
        </li>
      </ol>
    </div>
  );
}
