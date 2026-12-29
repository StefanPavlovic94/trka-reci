import { describe, expect, it } from 'vitest';
import { FINISH_FLAG, TIMING, type Phase } from '../../core/race/raceMachine';
import {
  carPosition,
  carStateForPhase,
  driveDurationMs,
  hasSteadyLights,
  showsBubble,
} from './raceView';

const PHASES: Phase[] = [
  'idle',
  'speaking',
  'gap',
  'listening',
  'waitingConfirm',
  'speakingFinal',
  'advancing',
  'finishing',
  'finished',
];

describe('carStateForPhase (architecture §10)', () => {
  it.each([
    ['speaking', 'talking'],
    ['speakingFinal', 'talking'],
    ['gap', 'listening'],
    ['listening', 'listening'],
    ['waitingConfirm', 'listening'],
    ['advancing', 'driving'],
    ['finishing', 'driving'],
    ['idle', 'idle'],
    ['finished', 'idle'],
  ] as const)('%s → %s', (phase, carState) => {
    expect(carStateForPhase(phase)).toBe(carState);
  });

  it('headlights are steady (no pulse) only while waiting for the parent', () => {
    expect(PHASES.filter(hasSteadyLights)).toEqual(['waitingConfirm']);
  });
});

describe('carPosition', () => {
  it('stands at the last raised flag while the word is said and heard', () => {
    for (const phase of ['idle', 'speaking', 'gap', 'listening', 'waitingConfirm'] as const) {
      expect(carPosition({ phase, raisedFlags: 0 })).toBe(0);
      expect(carPosition({ phase, raisedFlags: 3 })).toBe(3);
    }
  });

  it('heads to the next flag while advancing (the flag is raised on arrival)', () => {
    expect(carPosition({ phase: 'advancing', raisedFlags: 0 })).toBe(1);
    expect(carPosition({ phase: 'advancing', raisedFlags: 4 })).toBe(5);
  });

  it('heads to the finish while finishing and stays there', () => {
    expect(carPosition({ phase: 'finishing', raisedFlags: 5 })).toBe(FINISH_FLAG);
    expect(carPosition({ phase: 'finished', raisedFlags: 5 })).toBe(FINISH_FLAG);
  });
});

describe('driveDurationMs', () => {
  it('is TIMING.driveMs to a flag and TIMING.finishMs to the finish', () => {
    expect(driveDurationMs('advancing', 1)).toBe(TIMING.driveMs);
    expect(driveDurationMs('listening', 1)).toBe(TIMING.driveMs);
    expect(driveDurationMs('finishing', 1)).toBe(TIMING.finishMs);
    expect(driveDurationMs('finished', 1)).toBe(TIMING.finishMs);
  });

  it('is scaled by the e2e time scale', () => {
    expect(driveDurationMs('advancing', 0.05)).toBeCloseTo(TIMING.driveMs * 0.05);
    expect(driveDurationMs('finishing', 0.05)).toBeCloseTo(TIMING.finishMs * 0.05);
  });
});

describe('showsBubble', () => {
  it('shows the word while the car says it and waits for the child', () => {
    expect(PHASES.filter(showsBubble)).toEqual([
      'speaking',
      'gap',
      'listening',
      'waitingConfirm',
      'speakingFinal',
    ]);
  });
});
