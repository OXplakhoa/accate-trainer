import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoachReport } from '../../../src/engine';
import { makeCoach, type CoachDeps } from '../../../src/ui/clayTable/coach';
import type { CoachWorkerPayload } from '../../../src/ui/sandbox/coach/payload';
import type { SandboxSessionState } from '../../../src/ui/sandbox/types';

const grade = { graded: true };
vi.mock('../../../src/engine', async (original) => ({
  ...(await original<typeof import('../../../src/engine')>()),
  gradeSelfCalc: vi.fn(() => grade),
}));

const session = {} as SandboxSessionState;
const report = {} as CoachReport;
type Handlers = Parameters<NonNullable<CoachDeps['start']>>[1];

function setup() {
  const jobs: { on: Handlers; cancel: ReturnType<typeof vi.fn> }[] = [];
  const graded = vi.fn();
  const changed = vi.fn();
  const coach = makeCoach({
    payload: () => ({}) as CoachWorkerPayload,
    changed,
    graded,
    start: (_payload, on) => {
      const cancel = vi.fn();
      jobs.push({ on, cancel });
      return cancel;
    },
  });
  return { coach, jobs, graded, changed };
}

describe('clay table coach', () => {
  beforeEach(() => vi.clearAllMocks());

  it('grades once, whichever of the report and the action comes last', () => {
    for (const reportFirst of [true, false]) {
      const { coach, jobs, graded } = setup();
      coach.begin(session, 'a');
      if (reportFirst) jobs[0]!.on.result(report);
      else coach.act('call');
      expect(graded).not.toHaveBeenCalled();
      if (reportFirst) coach.act('call');
      else jobs[0]!.on.result(report);
      expect(graded).toHaveBeenCalledOnce();
      coach.act('fold');
      expect(graded).toHaveBeenCalledOnce();
      expect(coach.turn?.action).toBe('call');
    }
  });

  it('keeps the answers given before the action and ignores later ones', () => {
    const { coach } = setup();
    coach.begin(session, 'a');
    coach.answer({ outs: 9 });
    coach.act('call');
    coach.answer({ outs: 4 });
    expect(coach.turn?.answers).toEqual({ outs: 9 });
  });

  it('starts one job per turn and cancels the old one on the next turn', () => {
    const { coach, jobs } = setup();
    coach.begin(session, 'a');
    coach.begin(session, 'a');
    expect(jobs).toHaveLength(1);
    coach.begin(session, 'b');
    expect(jobs[0]!.cancel).toHaveBeenCalledOnce();
    jobs[0]!.on.result(report);
    expect(coach.turn).toMatchObject({ key: 'b', report: null });
    coach.clear();
    expect(jobs[1]!.cancel).toHaveBeenCalledOnce();
    expect(coach.turn).toBeNull();
  });

  it('marks the turn failed when the job errors or cannot start', () => {
    const { coach, jobs, graded } = setup();
    coach.begin(session, 'a');
    jobs[0]!.on.error();
    expect(coach.turn?.failed).toBe(true);
    coach.act('call');
    expect(graded).not.toHaveBeenCalled();
    const broken = makeCoach({
      payload: () => {
        throw new Error('no hand');
      },
      changed: vi.fn(),
      graded,
    });
    broken.begin(session, 'a');
    expect(broken.turn?.failed).toBe(true);
  });
});
