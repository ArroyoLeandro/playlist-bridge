import { useState } from 'react';
import { spotifyRedirectUri } from '../../adapters/spotify/auth';
import { YOUTUBE_SCOPE } from '../../adapters/youtube/auth';
import { routePath } from '../../app/router';
import { CopyField } from '../components/CopyField';
import { InternalLink } from '../components/Layout';

/**
 * A screenshot stored at public/guia/<file>. Until the file exists, a dashed placeholder
 * shows where it goes.
 */
function Screenshot({ file, caption }: { file: string; caption: string }) {
  const [missing, setMissing] = useState(false);
  return (
    <figure className="shot-placeholder">
      {missing ? (
        <div aria-hidden="true">Captura pendiente: public/guia/{file}</div>
      ) : (
        <img src={`/guia/${file}`} alt={caption} loading="lazy" onError={() => setMissing(true)} />
      )}
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

export function GuidePage() {
  const origin = window.location.origin;
  const redirectUri = spotifyRedirectUri(origin);
  const isLocalhost = window.location.hostname === 'localhost';

  return (
    <article className="page guide">
      <h1>Guía de configuración</h1>
      <p>
        Esta página no tiene apps propias en Spotify ni en Google: cada persona crea las suyas y pega aquí sus
        identificadores. Así la cuota de YouTube y el límite de usuarios de Spotify corren por tu cuenta y no se
        comparten con nadie. Lleva unos 15 minutos y se hace una sola vez.
      </p>

      <section className="values">
        <h2>Los dos valores que vas a pegar</h2>
        <p>Salen de la dirección de esta página. Cópialos tal cual, sin espacios ni barra final.</p>
        <CopyField label="Redirect URI (Spotify)" value={redirectUri} />
        <CopyField label="Origen autorizado de JavaScript (Google)" value={origin} />
        {isLocalhost && (
          <p className="error">
            Spotify no acepta direcciones con «localhost». Abre esta página como{' '}
            <a href={window.location.href.replace('localhost', '127.0.0.1')}>
              {window.location.href.replace('localhost', '127.0.0.1')}
            </a>{' '}
            y copia los valores desde ahí.
          </p>
        )}
      </section>

      <section>
        <h2>Spotify</h2>
        <p>
          Necesitas una cuenta de <strong>Spotify Premium</strong>: Spotify exige Premium al dueño de una app en modo
          de desarrollo.
        </p>
        <ol className="instructions">
          <li>
            Entra en{' '}
            <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener noreferrer">
              developer.spotify.com/dashboard
            </a>{' '}
            con tu cuenta de Spotify y acepta los términos si es la primera vez.
            <Screenshot file="spotify-1-dashboard.png" caption="Panel de Spotify for Developers, con el botón Create app" />
          </li>
          <li>
            Pulsa <strong>Create app</strong>. Completa nombre y descripción (por ejemplo «Copiar a YouTube»). En{' '}
            <strong>Redirect URIs</strong> pega la Redirect URI de arriba y pulsa <strong>Add</strong>. En «Which API/SDKs
            are you planning to use?» marca <strong>Web API</strong>. Acepta los términos y pulsa <strong>Save</strong>.
            <Screenshot file="spotify-2-create-app.png" caption="Formulario Create app de Spotify" />
          </li>
          <li>
            En la página de la app pulsa <strong>Settings</strong> y, en la pestaña <strong>Basic Information</strong>,
            copia el <strong>Client ID</strong> (32 letras y números). No necesitas el Client secret: no lo pegues en
            ningún lado.
            <Screenshot file="spotify-3-client-id.png" caption="Sección Credentials de la app. El Client ID está tapado en la captura." />
          </li>
          <li>
            Como dueño de la app ya tienes acceso. Si alguien más va a usar tu Client ID, agrégalo en{' '}
            <strong>User Management</strong> con su nombre y el correo de su cuenta de Spotify (hasta 5 personas además
            de ti). Es mejor que cada persona cree su propia app con esta guía.
          </li>
        </ol>
        <p className="hint">
          Spotify solo deja leer las canciones de las playlists que creaste tú. Para copiar una playlist ajena o una de
          Spotify, crea una playlist propia, agrégale esas canciones y elígela.
        </p>
      </section>

      <section>
        <h2>Google y YouTube</h2>
        <p>Usa la misma cuenta de Google que tiene tu canal de YouTube.</p>
        <ol className="instructions">
          <li>
            Entra en{' '}
            <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener noreferrer">
              Google Cloud Console
            </a>{' '}
            y crea un proyecto nuevo (por ejemplo «copiar-playlists»). La API de YouTube no cobra: tiene una cuota diaria
            gratuita.
            <Screenshot file="google-1-new-project.png" caption="Pantalla Proyecto nuevo en Google Cloud Console" />
          </li>
          <li>
            Con el proyecto elegido, ve a <strong>APIs y servicios → Biblioteca</strong>, busca{' '}
            <strong>YouTube Data API v3</strong> y pulsa <strong>Habilitar</strong>.
            <Screenshot file="google-2-enable-api.png" caption="YouTube Data API v3 en la biblioteca, con el botón Habilitar" />
          </li>
          <li>
            Ve a <strong>Google Auth Platform</strong> (en algunos menús figura como «Pantalla de consentimiento de
            OAuth») y pulsa <strong>Comenzar</strong>. El asistente tiene cuatro pasos: en{' '}
            <strong>Información de la app</strong> escribe un nombre y elige tu correo de asistencia; en{' '}
            <strong>Público</strong> elige <strong>Usuarios externos</strong>; en <strong>Información de contacto</strong>{' '}
            escribe tu correo; en <strong>Finalizar</strong> acepta la política de datos. Después pulsa{' '}
            <strong>Crear</strong>.
            <Screenshot file="google-3-auth-platform.png" caption="Paso Público del asistente, con Usuarios externos elegido" />
          </li>
          <li>
            En <strong>Público</strong>, deja el estado de publicación en <strong>Prueba</strong> y, en{' '}
            <strong>Usuarios de prueba</strong>, pulsa <strong>Add users</strong> y agrega tu correo de Google. Solo los
            usuarios de prueba pueden conectar la app.
            <Screenshot file="google-4-test-users.png" caption="Sección Público con tu correo en Usuarios de prueba" />
          </li>
          <li>
            En <strong>Clientes</strong>, pulsa <strong>Crear cliente</strong> y elige el tipo{' '}
            <strong>Aplicación web</strong>. En <strong>Orígenes autorizados de JavaScript</strong> agrega el origen de
            arriba. No hace falta agregar URIs de redireccionamiento. Pulsa <strong>Crear</strong>.
            <Screenshot file="google-5-create-client.png" caption="Formulario Crear ID de cliente de OAuth, de tipo Aplicación web. El origen está tapado en la captura." />
          </li>
          <li>
            En el aviso «Se creó el cliente de OAuth», copia el <strong>ID de cliente</strong> (termina en
            .apps.googleusercontent.com). El secreto del cliente no se usa: no lo pegues en ningún lado.
            <Screenshot file="google-6-client-created.png" caption="Aviso Se creó el cliente de OAuth. El ID de cliente está tapado en la captura." />
          </li>
        </ol>
        <p>
          Al conectar YouTube, Google mostrará «Google no ha verificado esta aplicación». Es esperable: la app es tuya, está en modo de
          prueba y Google no la revisó. Pulsa <strong>Continuar</strong> y acepta el permiso para administrar tu cuenta de
          YouTube (<code>{YOUTUBE_SCOPE}</code>), que hace falta para crear la playlist y agregarle videos.
        </p>
        <Screenshot file="google-7-unverified-warning.png" caption="Aviso Google no ha verificado esta aplicación, con el enlace Continuar" />
      </section>

      <section>
        <h2>Último paso</h2>
        <p>
          Abre <InternalLink to={routePath.copy}>Copiar una playlist</InternalLink>, pega los dos Client IDs y pulsa
          «Guardar y seguir». Quedan guardados solo en este navegador.
        </p>
        <h3>Si algo falla</h3>
        <ul>
          <li>
            «INVALID_CLIENT: Invalid redirect URI» en Spotify: la Redirect URI de tu app no coincide letra por letra con
            la de arriba.
          </li>
          <li>
            «Error 400: redirect_uri_mismatch» u «origin_mismatch» en Google: falta el origen de arriba en los orígenes
            autorizados, o tiene una barra final.
          </li>
          <li>«Error 403: access_denied» en Google: tu correo no está en Usuarios de prueba.</li>
          <li>
            Spotify responde que el usuario no está registrado: agrega el correo de esa cuenta en User Management.
          </li>
        </ul>
      </section>
    </article>
  );
}
