import { useState } from 'react';
import type { SourcePlaylist } from '../../core/model';
import { formatNumber } from '../format';

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

export function PlaylistPicker({
  playlists,
  selectedId,
  loadingId,
  onSelect,
}: {
  playlists: SourcePlaylist[];
  selectedId: string | null;
  loadingId: string | null;
  onSelect: (playlist: SourcePlaylist) => void;
}) {
  const [filter, setFilter] = useState('');
  if (playlists.length === 0) {
    return <p className="hint">Tu cuenta de Spotify no tiene playlists. Crea una en Spotify y vuelve a cargar la lista.</p>;
  }
  const query = normalize(filter.trim());
  const shown = query ? playlists.filter((p) => normalize(p.name).includes(query)) : playlists;
  return (
    <>
      {playlists.length > 8 && (
        <input
          type="search"
          className="playlist-filter"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder={`Buscar entre tus ${formatNumber(playlists.length)} playlists`}
          aria-label="Buscar playlist"
        />
      )}
      {shown.length === 0 && <p className="hint">Ninguna playlist se llama así.</p>}
      <ul className="playlists">
        {shown.map((playlist) => (
          <li key={playlist.id}>
            <button
              type="button"
              className="playlist"
              aria-pressed={playlist.id === selectedId}
              aria-busy={playlist.id === loadingId}
              onClick={() => onSelect(playlist)}
            >
              {playlist.coverUrl ? (
                <img src={playlist.coverUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
              ) : (
                <span className="cover-placeholder" aria-hidden="true" />
              )}
              <strong>{playlist.name}</strong>
              <span className="playlist-meta">
                {playlist.id === loadingId
                  ? 'Leyendo canciones…'
                  : `${formatNumber(playlist.trackCount)} canciones${playlist.ownedByUser ? '' : ` · de ${playlist.ownerName}`}`}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
