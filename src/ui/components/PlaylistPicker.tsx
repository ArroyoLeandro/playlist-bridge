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
    return <p className="hint">Tu cuenta de Spotify no tiene playlists. Creá una en Spotify y volvé a cargar la lista.</p>;
  }
  const query = normalize(filter.trim());
  const shown = query ? playlists.filter((p) => normalize(p.name).includes(query)) : playlists;
  return (
    <>
      <input
        type="search"
        className="playlist-filter"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        placeholder={`Buscar entre tus ${formatNumber(playlists.length)} playlists`}
        aria-label="Buscar playlist"
      />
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

/** The picker while Spotify answers: the same search box and grid, with cards of the final size. */
export function PlaylistPickerSkeleton() {
  return (
    <div role="status" aria-label="Cargando tus playlists">
      <input type="search" className="playlist-filter" placeholder="Buscar playlist" aria-hidden="true" disabled tabIndex={-1} />
      <ul className="playlists" aria-hidden="true">
        {Array.from({ length: 12 }, (_, index) => (
          <li key={index}>
            {/* Same elements as a real card, so the swap moves nothing. */}
            <span className="playlist playlist-skeleton">
              <span className="cover-placeholder skeleton" />
              <strong>
                <span className="skeleton skeleton-text" />
              </strong>
              <span className="playlist-meta">
                <span className="skeleton skeleton-text short" />
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
