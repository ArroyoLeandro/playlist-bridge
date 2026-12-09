import { useState } from 'react';

/** Sample searches scrolling behind the diagram: a Spotify track and the kind of video it lands on. */
const SAMPLES: [string, string][] = [
  ['Soda Stereo - Persiana americana', 'Official Video'],
  ['Mercedes Sosa - Gracias a la vida', 'Topic'],
  ['Charly García - Demoliendo hoteles', 'Official Audio'],
  ['Gustavo Cerati - Crimen', 'Official Video'],
  ['Fito Páez - Mariposa Tecknicolor', 'Topic'],
  ['Los Fabulosos Cadillacs - Matador', 'Official Video'],
];

/** Hero mark: Spotify and YouTube joined in the middle by the browser, where the copy happens. */
export function BridgeMark() {
  const [paused, setPaused] = useState(false);
  return (
    <div className="bridge-mark">
      <div className="sample-lines" aria-hidden="true">
        <div className={paused ? 'sample-track paused' : 'sample-track'}>
          {[0, 1].map((copy) => (
            <div key={copy} className="sample-group">
              {SAMPLES.map(([track, video]) => (
                <div key={track}>
                  <span>{track}</span>
                  <b> → {video}</b>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <button
        type="button"
        className="motion-control"
        aria-pressed={paused}
        aria-label="Pausar el fondo animado"
        onClick={() => setPaused(!paused)}
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="currentColor">
          {paused ? <path d="M4 2.5v11l9-5.5z" /> : <path d="M4 3h3v10H4zm5 0h3v10H9z" />}
        </svg>
      </button>
      <div className="flow" aria-hidden="true">
        <svg viewBox="0 0 400 300" className="flow-lines">
          <path d="M 80 70 C 160 70, 160 150, 200 150" />
          <path d="M 200 150 C 240 150, 240 70, 320 70" />
          <path d="M 200 150 L 200 250" className="dash" />
        </svg>
        <span className="node n1">Spotify</span>
        <span className="node n2">YouTube</span>
        <span className="node n3">En tu navegador</span>
        <span className="center">
          <svg viewBox="0 0 120 40" width="100%" height="100%">
            <path d="M14 30a6 6 0 1 1-2-4.5V6l16-3v22a6 6 0 1 1-2-4.5V9.5L14 12z" className="glyph" />
            <path d="M48 20h24M64 12l8 8-8 8" className="arrow" />
            <path d="M88 7v26l24-13z" className="glyph" />
          </svg>
        </span>
      </div>
    </div>
  );
}
