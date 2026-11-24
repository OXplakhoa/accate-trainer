import { DrillScene } from '../drill3d/scene/DrillScene';
import { SandboxApp } from '../sandbox/SandboxApp';
import type { SandboxSettings } from '../sandbox/types';
import { toLiveSceneSnapshot } from './snapshot';

export function LiveSandbox3d({
  initialSeed,
  initialSettings,
}: {
  readonly initialSeed?: string;
  readonly initialSettings?: Partial<SandboxSettings>;
}) {
  return (
    <SandboxApp
      initialSeed={initialSeed}
      initialSettings={initialSettings}
      storage={null}
      renderTableView={(view) => (
        <DrillScene
          phase="decision"
          highlight={null}
          spot={toLiveSceneSnapshot(view)}
          reducedMotion={view.reducedMotion}
        />
      )}
    />
  );
}
