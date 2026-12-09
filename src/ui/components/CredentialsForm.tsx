import { useState } from 'react';
import {
  type Credentials,
  isValidGoogleClientId,
  isValidSpotifyClientId,
} from '../../adapters/storage/browserStores';

export function CredentialsForm({
  initial,
  onSave,
}: {
  initial: Credentials;
  onSave: (credentials: Credentials) => void;
}) {
  const [spotify, setSpotify] = useState(initial.spotifyClientId);
  const [google, setGoogle] = useState(initial.googleClientId);
  const [touched, setTouched] = useState(false);
  const spotifyOk = isValidSpotifyClientId(spotify);
  const googleOk = isValidGoogleClientId(google);

  return (
    <form
      className="credentials"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTouched(true);
        if (!spotifyOk || !googleOk) return;
        onSave({ spotifyClientId: spotify, googleClientId: google });
      }}
    >
      <label className="field">
        <span>Client ID de Spotify</span>
        <input
          value={spotify}
          onChange={(event) => {
            setSpotify(event.target.value);
          }}
          spellCheck={false}
          autoComplete="off"
          placeholder="32 letras y números"
          aria-invalid={touched && !spotifyOk}
          aria-describedby="spotify-help"
        />
        <small id="spotify-help" className={touched && !spotifyOk ? 'error' : undefined}>
          {touched && !spotifyOk
            ? 'Debe tener 32 caracteres hexadecimales (0-9, a-f). Copialo del panel de tu app de Spotify.'
            : 'Está en developer.spotify.com, en la página de tu app.'}
        </small>
      </label>
      <label className="field">
        <span>Client ID de Google (OAuth)</span>
        <input
          value={google}
          onChange={(event) => {
            setGoogle(event.target.value);
          }}
          spellCheck={false}
          autoComplete="off"
          placeholder="123456789012-abc….apps.googleusercontent.com"
          aria-invalid={touched && !googleOk}
          aria-describedby="google-help"
        />
        <small id="google-help" className={touched && !googleOk ? 'error' : undefined}>
          {touched && !googleOk
            ? 'Debe terminar en .apps.googleusercontent.com. Usá el ID de cliente, no el secreto.'
            : 'Está en Google Cloud Console, en Credenciales.'}
        </small>
      </label>
      <div className="panel-actions">
        <span className="hint">Se guardan solo en este navegador.</span>
        <button type="submit" className="button primary">
          Guardar y seguir
        </button>
      </div>
    </form>
  );
}
