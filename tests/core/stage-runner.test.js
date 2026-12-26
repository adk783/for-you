import assert from 'node:assert/strict';
import { test } from 'node:test';

import { STAGE_STATE, runStages } from '../../docs/js/core/stage-runner.js';

function createRecordingStage(name, events, handoffToReturn) {
  return {
    name,
    stage: {
      async run(handoff) {
        events.push({ type: 'run', name, handoff });
        return handoffToReturn;
      },
    },
  };
}

test('runs stages in order and passes each handoff to the next stage', async () => {
  const events = [];
  const firstHandoff = { originRect: 'first' };
  const secondHandoff = { originRect: 'second' };
  const entries = [
    createRecordingStage('a', events, firstHandoff),
    createRecordingStage('b', events, secondHandoff),
  ];

  const lastHandoff = await runStages(entries, {
    setStageState: () => {},
    initialHandoff: { originRect: 'initial' },
  });

  const runs = events.filter((event) => event.type === 'run');
  assert.deepEqual(
    runs.map((event) => [event.name, event.handoff.originRect]),
    [
      ['a', 'initial'],
      ['b', 'first'],
    ],
  );
  assert.equal(lastHandoff, secondHandoff);
});

test('activates the next stage before idling the finished one, with no await in between', async () => {
  const events = [];
  const entries = [createRecordingStage('a', events, null), createRecordingStage('b', events, null)];

  await runStages(entries, {
    setStageState: (name, state) => events.push({ type: 'state', name, state }),
  });

  const summary = events.map((event) =>
    event.type === 'state' ? `${event.name}:${event.state}` : `run:${event.name}`,
  );
  assert.deepEqual(summary, [
    `a:${STAGE_STATE.ACTIVE}`,
    'run:a',
    `b:${STAGE_STATE.ACTIVE}`,
    `a:${STAGE_STATE.IDLE}`,
    'run:b',
  ]);
});

test('leaves the last stage active', async () => {
  const states = new Map();
  const entries = [createRecordingStage('a', [], null), createRecordingStage('b', [], null)];

  await runStages(entries, { setStageState: (name, state) => states.set(name, state) });

  assert.equal(states.get('a'), STAGE_STATE.IDLE);
  assert.equal(states.get('b'), STAGE_STATE.ACTIVE);
});

test('propagates a stage failure and does not run later stages', async () => {
  const events = [];
  const failure = new Error('stage failed');
  const entries = [
    { name: 'a', stage: { run: async () => Promise.reject(failure) } },
    createRecordingStage('b', events, null),
  ];

  await assert.rejects(runStages(entries, { setStageState: () => {} }), failure);
  assert.equal(events.length, 0);
});

test('a stage that stays under the next one is not set idle by the runner', async () => {
  const states = [];
  const entries = [
    { ...createRecordingStage('map', [], null), staysUnderNext: true },
    createRecordingStage('sky', [], null),
  ];

  await runStages(entries, { setStageState: (name, state) => states.push([name, state]) });

  assert.deepEqual(states, [
    ['map', STAGE_STATE.ACTIVE],
    ['sky', STAGE_STATE.ACTIVE],
  ]);
});

test('takes stages from a generator, and builds each one only when its turn comes', async () => {
  const events = [];
  function* playTwice() {
    for (const pass of [1, 2]) {
      events.push({ type: 'build', name: `pass ${pass}` });
      yield createRecordingStage('envelope', events, null);
      yield createRecordingStage('closing', events, null);
    }
  }

  await runStages(playTwice(), {
    setStageState: (name, state) => events.push({ type: 'state', name, state }),
  });

  const summary = events.map((event) =>
    event.type === 'state' ? `${event.name}:${event.state}` : `${event.type}:${event.name}`,
  );
  const [envelopeShown, closingShown, envelopeHidden, closingHidden] = [
    `envelope:${STAGE_STATE.ACTIVE}`,
    `closing:${STAGE_STATE.ACTIVE}`,
    `envelope:${STAGE_STATE.IDLE}`,
    `closing:${STAGE_STATE.IDLE}`,
  ];
  assert.deepEqual(summary, [
    'build:pass 1',
    envelopeShown,
    'run:envelope',
    closingShown,
    envelopeHidden,
    'run:closing',
    'build:pass 2',
    envelopeShown,
    closingHidden,
    'run:envelope',
    closingShown,
    envelopeHidden,
    'run:closing',
  ]);
});
