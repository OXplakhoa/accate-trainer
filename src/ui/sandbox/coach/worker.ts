import { handleCoachWorkerMessage } from './workerHandler';
import type { CoachWorkerPayload } from './payload';
self.onmessage = (event: MessageEvent<CoachWorkerPayload>) => {
  handleCoachWorkerMessage(event.data, (message) => self.postMessage(message));
};
