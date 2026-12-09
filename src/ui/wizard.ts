export type Step = 1 | 2 | 3 | 4;

export interface WizardState {
  credentialsSaved: boolean;
  spotifyConnected: boolean;
  hasJob: boolean;
}

/** Steps the user can open: each one needs what the previous one produces. */
export function reachableSteps({ credentialsSaved, spotifyConnected, hasJob }: WizardState): Step[] {
  const steps: Step[] = [1];
  if (!credentialsSaved) return steps;
  steps.push(2);
  if (!spotifyConnected) return steps;
  steps.push(3);
  if (hasJob) steps.push(4);
  return steps;
}

/** Where the wizard opens: the first step that still needs something from the user. */
export function firstStep(state: WizardState): Step {
  if (!state.credentialsSaved) return 1;
  if (!state.spotifyConnected) return 2;
  return 3;
}
