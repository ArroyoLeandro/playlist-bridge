import { CSP_URL, REPO_URL } from '../../app/config';

export function PrivacyPage({ onDeleteAll }: { onDeleteAll: () => void }) {
  return (
    <article className="page privacy">
      <h1>Privacidad</h1>
      <p>
        Esta página es un conjunto de archivos estáticos. No tiene servidor propio, base de datos ni analítica. Todo lo
        que hace ocurre en tu navegador.
      </p>

      <h2>Qué se guarda y dónde</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Dato</th>
            <th scope="col">Dónde</th>
            <th scope="col">Hasta cuándo</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Tus Client IDs de Spotify y de Google</td>
            <td>localStorage</td>
            <td>Hasta que los borres</td>
          </tr>
          <tr>
            <td>Progreso de cada copia: canciones, video elegido para cada una e ID de la playlist de YouTube</td>
            <td>localStorage</td>
            <td>Hasta que los borres o toques «Olvidar»</td>
          </tr>
          <tr>
            <td>Resultados de búsqueda en YouTube, para no pagar dos veces la misma búsqueda</td>
            <td>localStorage</td>
            <td>Hasta que los borres</td>
          </tr>
          <tr>
            <td>Si elegiste el tema claro u oscuro</td>
            <td>localStorage</td>
            <td>Hasta que los borres</td>
          </tr>
          <tr>
            <td>Cuota de YouTube usada hoy</td>
            <td>localStorage</td>
            <td>Se reinicia cada día a la medianoche del Pacífico</td>
          </tr>
          <tr>
            <td>Tokens de acceso de Spotify y de YouTube</td>
            <td>sessionStorage</td>
            <td>Hasta cerrar la pestaña. El de YouTube vence en una hora y el de Spotify se renueva solo mientras la pestaña siga abierta.</td>
          </tr>
        </tbody>
      </table>

      <h2>Qué se envía y a quién</h2>
      <ul>
        <li>
          <strong>Spotify</strong> (accounts.spotify.com y api.spotify.com): tu inicio de sesión y las consultas para leer
          tus playlists. Las portadas se cargan desde los servidores de imágenes de Spotify.
        </li>
        <li>
          <strong>Google</strong> (accounts.google.com y www.googleapis.com): tu inicio de sesión, las búsquedas de cada
          canción en YouTube y la creación de la playlist con sus videos. El script de inicio de sesión de Google es el
          único código de terceros que carga la página.
        </li>
        <li>
          <strong>YouTube</strong>, que también es de Google: en «Para revisar a mano», las miniaturas de los videos se
          cargan desde i.ytimg.com, y al tocar una se abre el reproductor de www.youtube-nocookie.com, la versión del
          reproductor que no guarda cookies de seguimiento hasta que le das play.
        </li>
      </ul>
      <p>
        Nada más. Vercel, que aloja los archivos, ve la visita como cualquier sitio web (tu dirección IP y tu navegador),
        pero nunca recibe tus credenciales, tus tokens ni tus playlists, porque esos datos viajan directo de tu navegador a
        Spotify y a Google.
      </p>

      <h2>Cómo se comprueba</h2>
      <p>
        El sitio se publica con una{' '}
        <a href={CSP_URL} target="_blank" rel="noopener noreferrer">
          política de seguridad de contenido (CSP)
        </a>{' '}
        que le prohíbe al navegador conectarse con cualquier dominio que no sea de Spotify o de Google. Podés verla en
        el repositorio, o abrir las herramientas de desarrollo del navegador (pestaña Red) durante una copia. Cada versión
        publicada corresponde a un commit del{' '}
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
          código abierto
        </a>
        .
      </p>

      <h2>Cómo borrar todo</h2>
      <p>
        El botón de abajo (también está al pie de cada página) borra todo lo que esta página guardó en tu navegador. Las
        playlists ya creadas en YouTube no se tocan.
      </p>
      <button type="button" className="button danger" onClick={onDeleteAll}>
        Borrar todos mis datos
      </button>
      <p>
        Para quitar también los permisos que diste, revocalos en{' '}
        <a href="https://www.spotify.com/account/apps/" target="_blank" rel="noopener noreferrer">
          tu cuenta de Spotify
        </a>{' '}
        y en{' '}
        <a href="https://myaccount.google.com/connections" target="_blank" rel="noopener noreferrer">
          tu cuenta de Google
        </a>
        , y borrá las apps que creaste en developer.spotify.com y en Google Cloud Console si ya no las vas a usar.
      </p>
    </article>
  );
}
