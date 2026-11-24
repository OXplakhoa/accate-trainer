import { describe, expect, it, vi } from 'vitest';
import { startReportJob } from '../../../src/ui/sandbox/coach/reportJob';
import type { CoachWorkerPayload } from '../../../src/ui/sandbox/coach/payload';
import type { CoachReport } from '../../../src/engine';

const report = {} as CoachReport;
const payload = {} as CoachWorkerPayload;

describe('coach report jobs', () => {
  it.each(['missing', 'throws', 'error'] as const)('falls back after Worker %s', async (mode) => {

    const result = vi.fn();
    const terminate = vi.fn();
    const worker = { postMessage: vi.fn(), terminate, onmessage: null, onerror: null };
    const createWorker = () => {
      if (mode !== 'error') throw new Error(mode);
      return worker as unknown as Worker;
    };
    startReportJob(payload, { result, error: vi.fn() }, { ...(mode === 'missing' ? {} : { createWorker }), createInline: () => ({ step: () => ({ done: true, samplesDone: 1, samplesTotal: 1 }), result: () => report }) });
    if (mode === 'error') {
      const handler = worker.onmessage as unknown as (event: { data: { type: string } }) => void;
      handler({ data: { type: 'error' } });
      expect(terminate).toHaveBeenCalledOnce();
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(result).toHaveBeenCalledWith(report);
  });
  it('surfaces a Worker error when fallback is disabled', () => {
    const error = vi.fn();
    const worker = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: null, onerror: null };
    startReportJob(payload, { result: vi.fn(), error }, { fallback: false, createWorker: () => worker as unknown as Worker });
    const handler = worker.onmessage as unknown as (event: { data: { type: string } }) => void;
    handler({ data: { type: 'error' } });
    expect(error).toHaveBeenCalledOnce();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });
});
