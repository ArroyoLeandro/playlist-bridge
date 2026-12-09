/**
 * YouTube's embedded player from the no-cookie domain. It loads only when the user opens a row,
 * and costs no API quota: the player is not part of the Data API.
 */
export function VideoPlayer({ videoId, title }: { videoId: string; title: string }) {
  return (
    <div className="player">
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`}
        title={`Reproductor: ${title}`}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}

/** The video's still from YouTube's image server, 16:9, at a fixed size so rows never jump. */
export function videoThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg`;
}
