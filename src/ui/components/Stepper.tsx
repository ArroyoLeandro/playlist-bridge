import type { Step } from '../wizard';

export const STEP_LABELS: Record<Step, string> = {
  1: 'Credenciales',
  2: 'Cuentas',
  3: 'Playlist',
  4: 'Revisión',
};

/** Progress across the copy wizard. Steps already reachable can be reopened. */
export function Stepper({
  current,
  reachable,
  done,
  onOpen,
}: {
  current: Step;
  reachable: Step[];
  done: Step[];
  onOpen: (step: Step) => void;
}) {
  return (
    <nav aria-label="Pasos de la copia">
      <ol className="stepper">
        {([1, 2, 3, 4] as Step[]).map((step) => {
          const isDone = done.includes(step) && step !== current;
          const state = step === current ? 'current' : isDone ? 'done' : reachable.includes(step) ? 'open' : 'locked';
          return (
            <li key={step} className={`stepper-item ${state}`}>
              <button
                type="button"
                onClick={() => onOpen(step)}
                disabled={!reachable.includes(step)}
                aria-current={step === current ? 'step' : undefined}
              >
                <span className="stepper-dot" aria-hidden="true">
                  {isDone ? (
                    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : (
                    step
                  )}
                </span>
                <span className="stepper-label">{STEP_LABELS[step]}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
