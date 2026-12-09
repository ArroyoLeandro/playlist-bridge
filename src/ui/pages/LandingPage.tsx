import { routePath } from '../../app/router';
import { BridgeMark } from '../components/BridgeMark';
import { InternalLink } from '../components/Layout';

export function LandingPage() {
  return (
    <div className="landing">
      <section className="hero">
        <div className="hero-main">
          <h1 className="hero-name">
            Lleva tu playlist de Spotify <span className="hero-text">a YouTube</span>
          </h1>
          <p className="hero-tagline">
            Elige una playlist y esta página busca cada canción en YouTube y arma una playlist nueva. Usa tus propias apps
            de Spotify y de Google, y los datos van de tu navegador a ellos, sin pasar por ningún otro servidor.
          </p>
          <div className="hero-actions">
            <InternalLink to={routePath.copy} className="button primary big">
              Pasar una playlist
            </InternalLink>
            <InternalLink to={routePath.guide} className="button big">
              Configurar mis apps
            </InternalLink>
          </div>
        </div>
        <BridgeMark />
      </section>

      <section className="landing-section" aria-labelledby="how-title">
        <h2 id="how-title">Cómo funciona</h2>
        <ol className="feature-row">
          <li>
            <h3>1 · Creas tus apps</h3>
            <p>
              Una app en Spotify y otra en Google, con tus cuentas. Lleva unos 15 minutos y se hace una sola vez.
            </p>
            <InternalLink to={routePath.guide}>Seguir la guía</InternalLink>
          </li>
          <li>
            <h3>2 · Conectas tus cuentas</h3>
            <p>
              Pegas los dos Client IDs y entras a Spotify y a Google. Los permisos quedan en esa pestaña y vencen solos.
            </p>
          </li>
          <li>
            <h3>3 · Eliges y la pasas</h3>
            <p>
              La página busca cada canción, prefiere audios oficiales y marca para revisar las que no encontró con
              seguridad.
            </p>
            <InternalLink to={routePath.copy}>Pasar una playlist</InternalLink>
          </li>
        </ol>
      </section>

      <section className="landing-section" aria-labelledby="facts-title">
        <h2 id="facts-title">Antes de empezar</h2>
        <dl className="facts">
          <div>
            <dt>Spotify Premium</dt>
            <dd>Spotify exige Premium a quien crea la app. La cuenta de YouTube puede ser gratuita.</dd>
          </div>
          <div>
            <dt>Unas 100 canciones por día</dt>
            <dd>
              Es la cuota diaria gratuita de YouTube. Una playlist de 320 canciones lleva cuatro días, y cada día sigues
              desde donde quedó.
            </dd>
          </div>
          <div>
            <dt>Solo tus playlists</dt>
            <dd>
              Spotify entrega las canciones de las playlists que creaste tú. Para copiar otra, pasa sus canciones a una
              playlist tuya.
            </dd>
          </div>
          <div>
            <dt>Nada pasa por otro servidor</dt>
            <dd>
              Tus credenciales y el progreso quedan en este navegador. Los detalles están en{' '}
              <InternalLink to={routePath.privacy}>Privacidad</InternalLink>.
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
