import type { SourcePlaylist } from '../../core/model';
import { formatNumber } from '../format';

export function PlaylistPicker({
  playlists,
  selectedId,
  onSelect,
}: {
  playlists: SourcePlaylist[];
  selectedId: string | null;
  onSelect: (playlist: SourcePlaylist) => void;
}) {
  if (playlists.length === 0) {
    return <p className="hint">Tu cuenta de Spotify no tiene playlists. Crea una en Spotify y vuelve a cargar la lista.</p>;
  }
  return (
    <ul className="playlists">
      {playlists.map((playlist) => (
        <li key={playlist.id}>
          <button
            type="button"
            className="playlist"
            aria-pressed={playlist.id === selectedId}
            onClick={() => onSelect(playlist)}
          >
            {playlist.coverUrl ? (
              <img src={playlist.coverUrl} alt="" loading="lazy" referrerPolicy="no-referrer" width={56} height={56} />
            ) : (
              <span className="cover-placeholder" aria-hidden="true" />
            )}
            <span className="playlist-text">
              <strong>{playlist.name}</strong>
              <span>
                {formatNumber(playlist.trackCount)} canciones
                {!playlist.ownedByUser && ` · de ${playlist.ownerName}`}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
