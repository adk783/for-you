/**
 * Stage sequencing. Pure logic: no DOM access, the caller supplies the state setter.
 */

/** Visibility states of a stage root, mirrored by CSS on `[data-state]`. */
export const STAGE_STATE = Object.freeze({
  IDLE: 'idle',
  PREPARING: 'preparing',
  ACTIVE: 'active',
});

/**
 * Runs stages one after the other, passing each stage's handoff to the next one.
 *
 * The next stage is set active before the finished one is set idle, synchronously,
 * so the browser cannot paint a blank frame between two stages. The last stage stays active.
 * A stage marked `staysUnderNext` is left as it is when the next one starts: the next stage
 * is drawn over it, and the caller sets it idle when it is no longer seen.
 *
 * The entries may come from a generator. It is asked for the next one only once the previous stage
 * has finished, and must answer without waiting: a pass can then be built when it starts, and
 * a generator that never ends plays the stages in a loop.
 *
 * @param {Iterable<{ name: string, staysUnderNext?: boolean,
 *   stage: { run: (handoff: object|null) => Promise<object|null> } }>} entries
 *   Stages in play order.
 * @param {Object} options
 * @param {(name: string, state: string) => void} options.setStageState Applies a STAGE_STATE to a stage.
 * @param {object|null} [options.initialHandoff] Handoff given to the first stage.
 * @returns {Promise<object|null>} The handoff returned by the last stage.
 * @throws Rethrows the first stage failure; later stages are not run.
 */
export async function runStages(entries, { setStageState, initialHandoff = null }) {
  let handoff = initialHandoff;
  let nameToHide = null;

  for (const { name, stage, staysUnderNext = false } of entries) {
    setStageState(name, STAGE_STATE.ACTIVE);
    if (nameToHide !== null) {
      setStageState(nameToHide, STAGE_STATE.IDLE);
    }
    handoff = await stage.run(handoff);
    nameToHide = staysUnderNext ? null : name;
  }

  return handoff;
}
