import * as THREE from 'three';
import type { RivalId } from '../../../engine';
import type { ScenePhase, SceneTableSnapshot } from '../contract';
import {
  buildCharacters,
  getLiveCharacterPose,
  PHASE_CHARACTER_POSES,
  type CharacterPoseState,
  type CharactersRig,
} from './buildCharacters';
import { buildRoomAndTable } from './buildRoomAndTable';
import { buildTabletop, type TabletopRig } from './buildTabletop';
import { CAMERA_PRESETS, computeCameraPreset, type CameraPreset } from './cameraPresets';
import {
  computeLiveFigureTargets,
  copyCharacterPose,
  createMutableCharacterPose,
  isHeroDecisionTurn,
  lerpCharacterPoseInto,
  planSceneMotion,
  type MutableCharacterPoseState,
  type SceneMotionState,
} from './motion';
import type { FigureFrameContext, FigureReactionKind } from './figures/rivalRig';
import { isRivalId } from '../../../engine';
import { disposeObject3DResources, releaseShared, SCENE_COLORS } from './palette';
import {
  computeSeatLayouts,
  getTableRivalOrder,
  getTableSeatCount,
  type SeatLayoutMap,
} from './seatLayout';
import { getEffectiveHighlight, getOccupiedRivals } from './snapshot';
import {
  classifyLiveProgress,
  getLiveProgressMark,
  planTableAnimations,
  type LiveProgressMark,
} from './tableMotion';

export { CAMERA_PRESETS, computeCameraPreset, type CameraPreset };

export type SceneControllerState = SceneMotionState;

const TRANSITION_DURATION_MS = 360;
const POSE_SETTLE_DURATION_MS = 260;

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

export function computeAdaptiveFov(baseFov: number, minHFov: number, aspect: number): number {
  if (aspect <= 0 || !Number.isFinite(aspect)) {
    return baseFov;
  }
  const minHRad = THREE.MathUtils.degToRad(minHFov);
  const vRadForMinH = 2 * Math.atan(Math.tan(minHRad / 2) / aspect);
  const vDeg = THREE.MathUtils.radToDeg(vRadForMinH);
  const maxVFov = Math.max(60, minHFov);
  return Math.min(maxVFov, Math.max(baseFov, vDeg));
}

function resolveTargetPose(
  state: SceneControllerState,
  seatLayouts: SeatLayoutMap,
): CharacterPoseState {
  if (state.spot.live) {
    if (state.reducedMotion) {
      return getLiveCharacterPose(null, false, null, seatLayouts);
    }
    return getLiveCharacterPose(
      state.spot.live.activeRival,
      isHeroDecisionTurn(state.spot),
      state.spot.live.street,
      seatLayouts,
    );
  }
  return PHASE_CHARACTER_POSES[state.phase];
}

export interface SceneRenderStats {
  readonly calls: number;
  readonly triangles: number;
  readonly geometries: number;
  readonly seatCount: number;
}

export class DrillSceneController {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly roomAndTable: THREE.Group;
  private readonly characters: CharactersRig;
  private readonly tabletop: TabletopRig;
  private readonly resizeObserver: ResizeObserver | null;
  private readonly onContextLostCallback: () => void;

  private disposed = false;
  private lastState: SceneControllerState;
  private liveHighWater: LiveProgressMark | null = null;
  private lastAcceptedLiveSpot: SceneTableSnapshot | null = null;
  private currentRivalOrder: readonly RivalId[] = [];
  private currentSeatLayouts: SeatLayoutMap;
  private currentSeatCount = 4;

  // Preallocated vectors & pose buffers so animation frames perform zero heap allocations
  private readonly currentPos = new THREE.Vector3();
  private readonly currentTarget = new THREE.Vector3();
  private readonly phaseStartPos = new THREE.Vector3();
  private readonly phaseStartTarget = new THREE.Vector3();
  private readonly phaseEndPos = new THREE.Vector3();
  private readonly phaseEndTarget = new THREE.Vector3();
  private currentBaseFov = 38;
  private currentMinHFov = 54;
  private readonly currentPose: MutableCharacterPoseState;
  private readonly transitionStartPose: MutableCharacterPoseState;
  private readonly transitionEndPose: MutableCharacterPoseState;

  private activeRafId: number | null = null;
  private resizeRafId: number | null = null;
  private activeTransitionKind: 'none' | 'phase' | 'pose' = 'none';
  private transitionStartTime = 0;
  private lastAnimTimestampMs = 0;
  private lastAggressorRival: RivalId | null = null;
  private readonly heroHeadPos = new THREE.Vector3(0, 0.72, 1.8);
  private readonly potCenterPos = new THREE.Vector3(0, 0.04, 0.12);
  private readonly boardCenterPos = new THREE.Vector3(0, 0.02, -0.22);
  private readonly activeHeadPos = new THREE.Vector3();
  private readonly aggressorHeadPos = new THREE.Vector3();
  private readonly liveFrameContext: {
    -readonly [K in keyof Omit<FigureFrameContext, 'ownSeat'>]: Omit<FigureFrameContext, 'ownSeat'>[K];
  } = {
    timeSec: 0,
    activeSeatHead: null,
    lastAggressorHead: null,
    heroHead: this.heroHeadPos,
    potCenter: this.potCenterPos,
    boardCenter: this.boardCenterPos,
    isHeroDecision: false,
    seatCount: 4,
    reducedMotion: false,
  };
  private readonly rivalLookAtScratch = new Map<RivalId, THREE.Vector3>();
  private phaseStartBaseFov = 38;
  private phaseStartMinHFov = 54;
  private phaseEndBaseFov = 38;
  private phaseEndMinHFov = 54;
  private width = 1;
  private height = 1;

  constructor(
    container: HTMLElement,
    initialState: SceneControllerState,
    onContextLost: () => void,
  ) {
    this.container = container;
    this.onContextLostCallback = onContextLost;
    this.lastState = initialState;

    this.currentRivalOrder = getTableRivalOrder(initialState.spot);
    this.currentSeatLayouts = computeSeatLayouts(this.currentRivalOrder);
    this.currentSeatCount = getTableSeatCount(initialState.spot);

    const initialPose = resolveTargetPose(initialState, this.currentSeatLayouts);
    this.currentPose = createMutableCharacterPose(initialPose);
    this.transitionStartPose = createMutableCharacterPose(initialPose);
    this.transitionEndPose = createMutableCharacterPose(initialPose);

    // Renderer setup — throws cleanly if WebGL is disabled so caller can switch to 2D fallback
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    const canvas = this.renderer.domElement;
    canvas.className = 'drill3d-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    (
      canvas as HTMLCanvasElement & { __drill3dInfo?: () => SceneRenderStats }
    ).__drill3dInfo = () => this.getRenderInfo();
    this.container.appendChild(canvas);

    // Scene & bright warm cream sunlit lighting
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SCENE_COLORS.roomWall);
    this.scene.fog = new THREE.Fog(SCENE_COLORS.roomWall, 10.5, 22);

    this.camera = new THREE.PerspectiveCamera(38, 16 / 10, 0.1, 32);

    this.setupLights();

    this.roomAndTable = buildRoomAndTable();
    this.syncRoomChairs(this.currentRivalOrder, this.currentSeatLayouts);
    this.scene.add(this.roomAndTable);

    this.characters = buildCharacters(this.currentRivalOrder);
    this.syncCharacters(initialState.spot, this.currentRivalOrder, this.currentSeatLayouts);
    this.scene.add(this.characters.root);

    this.tabletop = buildTabletop(initialState.spot);
    this.scene.add(this.tabletop.root);
    this.tabletop.updateHighlight(getEffectiveHighlight(initialState.spot, initialState.highlight));

    // Snap immediately to initial phase & pose
    this.characters.setReducedMotion?.(initialState.reducedMotion);
    if (initialState.spot.live) {
      this.characters.setRivalMood?.('nong', { tilt: initialState.spot.live.nongTilted ? 1 : 0 });
      this.applyLiveTargets(initialState);
    }
    this.snapCameraAndPose(initialState.phase, this.currentSeatCount, initialPose);
    if (initialState.spot.live) {
      this.characters.update?.(0, this.buildLiveFrameContext(performance.now() / 1000, initialState));
    }

    // Track monotonic live progress and play initial deal once if eligible
    let shouldStartInitialDealLoop = false;
    if (initialState.spot.live) {
      const initialPlan = planTableAnimations(null, initialState.spot, initialState.reducedMotion, null);
      this.liveHighWater = initialPlan.highWater ?? getLiveProgressMark(initialState.spot.live);
      this.lastAcceptedLiveSpot = initialState.spot;
      if (
        !initialState.reducedMotion &&
        initialPlan.mode === 'animate' &&
        initialPlan.animations.length > 0
      ) {
        this.tabletop.playAnimations?.(initialPlan.animations, performance.now());
        shouldStartInitialDealLoop = this.tabletop.hasActiveAnimations?.() ?? false;
      }
    }

    this.measureAndResize(true);
    if (shouldStartInitialDealLoop) {
      this.ensureAnimationLoop();
    }

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.disposed) {
          return;
        }
        if (this.resizeRafId !== null) {
          cancelAnimationFrame(this.resizeRafId);
        }
        this.resizeRafId = requestAnimationFrame(this.handleResizeFrame);
      });
      this.resizeObserver.observe(this.container);
    } else {
      this.resizeObserver = null;
    }
  }

  public getRenderInfo(): SceneRenderStats {
    const info = this.renderer.info?.render;
    const mem = this.renderer.info?.memory;
    return {
      calls: info?.calls ?? 0,
      triangles: info?.triangles ?? 0,
      geometries: mem?.geometries ?? 0,
      seatCount: this.currentSeatCount,
    };
  }

  private buildLiveFrameContext(
    timeSec: number,
    state: SceneControllerState,
  ): Omit<FigureFrameContext, 'ownSeat'> {
    const live = state.spot.live;
    const activeRival = live?.activeRival ?? null;
    let activeSeatHead: THREE.Vector3 | null = null;
    if (activeRival) {
      const layout = this.currentSeatLayouts[activeRival];
      if (layout) {
        this.activeHeadPos.set(layout.characterPos[0], 0.72, layout.characterPos[2]);
        activeSeatHead = this.activeHeadPos;
      }
    }

    let lastAggressorHead: THREE.Vector3 | null = null;
    if (this.lastAggressorRival) {
      const layout = this.currentSeatLayouts[this.lastAggressorRival];
      if (layout) {
        this.aggressorHeadPos.set(layout.characterPos[0], 0.72, layout.characterPos[2]);
        lastAggressorHead = this.aggressorHeadPos;
      }
    }

    const ctx = this.liveFrameContext;
    ctx.timeSec = timeSec;
    ctx.activeSeatHead = activeSeatHead;
    ctx.lastAggressorHead = lastAggressorHead;
    ctx.heroHead = this.heroHeadPos;
    ctx.potCenter = this.potCenterPos;
    ctx.boardCenter = this.boardCenterPos;
    ctx.isHeroDecision = isHeroDecisionTurn(state.spot);
    ctx.seatCount = this.currentSeatCount;
    ctx.reducedMotion = state.reducedMotion;
    return ctx;
  }

  private applyLiveTargets(state: SceneControllerState): void {
    const live = state.spot.live;
    if (!live) return;
    const activeSeat = live.activeRival ?? (isHeroDecisionTurn(state.spot) ? 'hero' : null);
    const targets = computeLiveFigureTargets(
      live.seats,
      activeSeat,
      isHeroDecisionTurn(state.spot),
      live.street,
      this.currentSeatLayouts,
    );
    for (const [rivalId, target] of targets) {
      const fig = this.characters.figures?.get(rivalId);
      let lookAt: THREE.Vector3 | null = null;
      if (target.lookAtPos) {
        let scratch = this.rivalLookAtScratch.get(rivalId);
        if (!scratch) {
          scratch = new THREE.Vector3();
          this.rivalLookAtScratch.set(rivalId, scratch);
        }
        scratch.set(target.lookAtPos[0], target.lookAtPos[1], target.lookAtPos[2]);
        lookAt = scratch;
      }
      fig?.setPoseTarget({
        lean: target.lean,
        twist: target.twist,
        lookAt,
        cardHold: target.cardHold,
      });
    }
  }

  private dispatchPublicLiveReactions(
    prevSpot: SceneTableSnapshot | null,
    nextSpot: SceneTableSnapshot,
  ): void {
    const prevLive = prevSpot?.live;
    const nextLive = nextSpot.live;
    if (!nextLive) return;

    if (!prevLive || prevLive.handNumber !== nextLive.handNumber || prevLive.street !== nextLive.street) {
      this.lastAggressorRival = null;
    }
    if (!prevLive || prevLive.handNumber !== nextLive.handNumber) {
      return;
    }

    const justSettled = prevLive.payoutTransfers.length === 0 && nextLive.payoutTransfers.length > 0;
    const prevById = new Map(prevLive.seats.map((s) => [s.id, s]));

    if (
      nextLive.lastDeclaredSeatId &&
      nextLive.lastDeclaredSeatId !== prevLive.lastDeclaredSeatId &&
      isRivalId(nextLive.lastDeclaredSeatId)
    ) {
      this.characters.react?.(nextLive.lastDeclaredSeatId, 'declare');
    }

    for (const nextSeat of nextLive.seats) {
      if (!isRivalId(nextSeat.id)) continue;
      const prevSeat = prevById.get(nextSeat.id);

      if (justSettled) {
        if (nextSeat.isWinner) {
          this.characters.react?.(nextSeat.id, 'win');
        } else if (prevSeat && prevSeat.status !== 'folded' && nextSeat.status !== 'out') {
          this.characters.react?.(nextSeat.id, 'lose');
        }
        continue;
      }

      if (!prevSeat) continue;

      if (prevSeat.status !== 'folded' && nextSeat.status === 'folded') {
        this.characters.react?.(nextSeat.id, 'fold');
        continue;
      }

      const actionChanged =
        nextSeat.lastAction !== null &&
        (prevSeat.lastAction === null ||
          prevSeat.lastAction.type !== nextSeat.lastAction.type ||
          prevSeat.lastAction.amount !== nextSeat.lastAction.amount ||
          nextLive.timelineLength > prevLive.timelineLength);

      if (actionChanged && nextSeat.lastAction) {
        const isAllIn = nextSeat.status === 'all-in' && prevSeat.status !== 'all-in';
        const kind: FigureReactionKind = isAllIn ? 'all-in' : nextSeat.lastAction.type;
        if (kind === 'bet' || kind === 'raise' || kind === 'all-in') {
          this.lastAggressorRival = nextSeat.id;
        }
        this.characters.react?.(nextSeat.id, kind, {
          amount: nextSeat.lastAction.amount,
          isAllInSized: isAllIn,
        });
      }
    }
  }

  private syncRoomChairs(rivalOrder: readonly RivalId[], layouts: SeatLayoutMap): void {
    const syncFn = this.roomAndTable.userData?.syncRivalChairs as
      | ((placements: readonly { readonly x: number; readonly z: number; readonly rotY: number }[]) => void)
      | undefined;
    if (!syncFn) {
      return;
    }
    const placements = rivalOrder.flatMap((id) => {
      const layout = layouts[id];
      return layout
        ? [{ x: layout.chairPos[0], z: layout.chairPos[2], rotY: layout.chairRotY }]
        : [];
    });
    syncFn(placements);
  }

  private syncCharacters(
    spot: SceneTableSnapshot,
    rivalOrder: readonly RivalId[],
    layouts: SeatLayoutMap,
  ): void {
    if (typeof this.characters.setSeatLayouts === 'function') {
      this.characters.setSeatLayouts(rivalOrder, layouts);
    } else {
      this.characters.setOccupiedRivals(getOccupiedRivals(spot));
    }
  }

  private setupLights(): void {
    // Warm ambient bounce lifted modestly so cabinet woodwork and near rail grain read clearly
    // while outer room edges still fall off into a cosy evening vignette
    const hemiLight = new THREE.HemisphereLight(0xf6e6ce, 0x8e6f54, 0.54);
    hemiLight.position.set(0, 6, 0);
    this.scene.add(hemiLight);

    // Warm overhead pendant lamp spotlight forming a distinct bright pool on the table felt
    // (the ONLY shadow-casting light, 1024x1024 map for mobile-friendly performance)
    const tableSpot = new THREE.SpotLight(0xfff0d2, 10.2, 9.5, Math.PI * 0.35, 0.84, 1.5);
    tableSpot.position.set(0, 2.82, -0.12);
    tableSpot.target.position.set(0, 0, -0.12);
    tableSpot.castShadow = true;
    tableSpot.shadow.mapSize.set(1024, 1024);
    tableSpot.shadow.camera.near = 0.6;
    tableSpot.shadow.camera.far = 7.5;
    tableSpot.shadow.bias = -0.0005;
    tableSpot.shadow.normalBias = 0.022;
    this.scene.add(tableSpot);
    this.scene.add(tableSpot.target);

    // Localized front-table fill positioned low and ahead of the near rail (z = 3.45, distance = 5.65)
    // so the full camera-facing near rail band and rival faces stay crisp without reaching the back wall
    const characterFill = new THREE.PointLight(0xffe8c6, 6.6, 5.65, 1.45);
    characterFill.position.set(0, 0.5, 3.45);
    this.scene.add(characterFill);

    // Localized short-range window-alcove bounce illuminating the tea cabinet woodwork & brass pulls
    const windowFill = new THREE.PointLight(0xffe8c6, 0.95, 3.2, 1.5);
    windowFill.position.set(-3.35, 0.25, -2.55);
    this.scene.add(windowFill);

    // Subtle warm window cross-rim accent for 3D form separation
    const rimFill = new THREE.DirectionalLight(0xffe7c4, 0.3);
    rimFill.position.set(-3.4, 3.0, 2.2);
    this.scene.add(rimFill);
  }

  private readonly handleResizeFrame = (): void => {
    this.resizeRafId = null;
    if (!this.disposed) {
      this.measureAndResize();
    }
  };

  private readonly handleAnimationFrame = (now: number): void => {
    if (this.disposed) {
      this.activeRafId = null;
      return;
    }

    const dtSec =
      this.lastAnimTimestampMs > 0 ? Math.min(0.1, Math.max(0, (now - this.lastAnimTimestampMs) / 1000)) : 1 / 60;
    this.lastAnimTimestampMs = now;

    const cameraOrPoseActive = this.stepCameraAndPoseTransition(now);
    const tabletopActive = this.tabletop.stepAnimations?.(now) ?? false;

    let figuresActive = false;
    if (this.lastState.spot.live && typeof this.characters.update === 'function') {
      this.characters.update(dtSec, this.buildLiveFrameContext(now / 1000, this.lastState));
      figuresActive = !this.lastState.reducedMotion && (this.characters.hasActiveTransitions?.() ?? false);
    } else {
      const allowBreathing = Boolean(this.lastState.spot.live) && !this.lastState.reducedMotion;
      this.characters.applyBreathing?.(allowBreathing ? now / 1000 : null);
    }

    this.renderOnce();

    if (cameraOrPoseActive || tabletopActive || figuresActive) {
      this.activeRafId = requestAnimationFrame(this.handleAnimationFrame);
    } else {
      this.lastAnimTimestampMs = 0;
      this.activeRafId = null;
    }
  };

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    if (this.disposed) {
      return;
    }
    this.cancelTransition();
    if (this.resizeRafId !== null) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = null;
    }
    this.onContextLostCallback();
  };

  private cancelTransition(): void {
    this.activeTransitionKind = 'none';
    if (this.activeRafId !== null) {
      cancelAnimationFrame(this.activeRafId);
      this.activeRafId = null;
    }
  }

  private applyCameraState(): void {
    const aspect = this.width / Math.max(1, this.height);
    this.camera.aspect = aspect;
    this.camera.fov = computeAdaptiveFov(this.currentBaseFov, this.currentMinHFov, aspect);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);
    this.camera.updateProjectionMatrix();
  }

  private renderOnce(): void {
    if (this.disposed) {
      return;
    }
    this.renderer.render(this.scene, this.camera);
  }

  private snapCameraAndPose(
    phase: ScenePhase,
    seatCount: number,
    pose: CharacterPoseState,
  ): void {
    this.activeTransitionKind = 'none';
    const preset = computeCameraPreset(phase, seatCount);
    this.currentPos.set(preset.position[0], preset.position[1], preset.position[2]);
    this.currentTarget.set(preset.target[0], preset.target[1], preset.target[2]);
    this.currentBaseFov = preset.baseFov;
    this.currentMinHFov = preset.minHFov;
    copyCharacterPose(pose, this.currentPose);
    if (!this.lastState.spot.live) {
      this.characters.applyPose(this.currentPose);
      this.characters.applyBreathing?.(null);
    }
    this.applyCameraState();
  }

  private snapToState(
    phase: ScenePhase,
    seatCount: number,
    pose: CharacterPoseState,
    render = true,
  ): void {
    this.cancelTransition();
    this.tabletop.snapAnimations?.();
    this.snapCameraAndPose(phase, seatCount, pose);
    if (render) {
      this.renderOnce();
    }
  }

  private startPhaseTransition(
    phase: ScenePhase,
    seatCount: number,
    endPose: CharacterPoseState,
  ): void {
    const preset = computeCameraPreset(phase, seatCount);
    this.activeTransitionKind = 'phase';
    this.transitionStartTime = performance.now();
    this.phaseStartPos.copy(this.currentPos);
    this.phaseStartTarget.copy(this.currentTarget);
    this.phaseStartBaseFov = this.currentBaseFov;
    this.phaseStartMinHFov = this.currentMinHFov;
    this.phaseEndPos.set(preset.position[0], preset.position[1], preset.position[2]);
    this.phaseEndTarget.set(preset.target[0], preset.target[1], preset.target[2]);
    this.phaseEndBaseFov = preset.baseFov;
    this.phaseEndMinHFov = preset.minHFov;
    copyCharacterPose(this.currentPose, this.transitionStartPose);
    copyCharacterPose(endPose, this.transitionEndPose);
    this.ensureAnimationLoop();
  }

  /**
   * Finite pose-only settle when active turn changes while keeping camera locked/decision-stable.
   */
  private startPoseTransition(endPose: CharacterPoseState): void {
    this.activeTransitionKind = 'pose';
    this.transitionStartTime = performance.now();
    copyCharacterPose(this.currentPose, this.transitionStartPose);
    copyCharacterPose(endPose, this.transitionEndPose);
    this.ensureAnimationLoop();
  }

  private stepCameraAndPoseTransition(now: number): boolean {
    if (this.activeTransitionKind === 'none') {
      return false;
    }

    if (this.activeTransitionKind === 'phase') {
      const rawT = Math.min(1, Math.max(0, (now - this.transitionStartTime) / TRANSITION_DURATION_MS));
      const eased = easeOutCubic(rawT);

      this.currentPos.lerpVectors(this.phaseStartPos, this.phaseEndPos, eased);
      this.currentTarget.lerpVectors(this.phaseStartTarget, this.phaseEndTarget, eased);
      this.currentBaseFov =
        this.phaseStartBaseFov + (this.phaseEndBaseFov - this.phaseStartBaseFov) * eased;
      this.currentMinHFov =
        this.phaseStartMinHFov + (this.phaseEndMinHFov - this.phaseStartMinHFov) * eased;
      lerpCharacterPoseInto(this.transitionStartPose, this.transitionEndPose, eased, this.currentPose);

      if (!this.lastState.spot.live) {
        this.characters.applyPose(this.currentPose);
      }
      this.applyCameraState();

      if (rawT >= 1) {
        this.activeTransitionKind = 'none';
        return false;
      }
      return true;
    }

    const rawT = Math.min(1, Math.max(0, (now - this.transitionStartTime) / POSE_SETTLE_DURATION_MS));
    const eased = easeOutCubic(rawT);
    lerpCharacterPoseInto(this.transitionStartPose, this.transitionEndPose, eased, this.currentPose);
    if (!this.lastState.spot.live) {
      this.characters.applyPose(this.currentPose);
    }

    if (rawT >= 1) {
      this.activeTransitionKind = 'none';
      return false;
    }
    return true;
  }

  /**
   * Runs a single unified on-demand rAF loop only while a camera/pose transition
   * or live tabletop animation is active, then stops strictly at completion.
   */
  private ensureAnimationLoop(): void {
    if (this.disposed || this.activeRafId !== null) {
      return;
    }
    this.activeRafId = requestAnimationFrame(this.handleAnimationFrame);
  }

  public measureAndResize(forceRender = false): void {
    if (this.disposed) {
      return;
    }
    const rect = this.container.getBoundingClientRect();
    const nextW = Math.max(1, Math.round(rect.width));
    const nextH = Math.max(1, Math.round(rect.height));
    if (nextW === this.width && nextH === this.height) {
      if (forceRender) {
        this.applyCameraState();
        this.renderOnce();
      }
      return;
    }
    this.width = nextW;
    this.height = nextH;
    this.renderer.setSize(nextW, nextH, false);
    this.applyCameraState();
    this.renderOnce();
  }

  public update(state: SceneControllerState): void {
    if (this.disposed) {
      return;
    }

    const prevState = this.lastState;
    const isAnimating =
      this.activeRafId !== null || (this.tabletop.hasActiveAnimations?.() ?? false);
    const plan = planSceneMotion(prevState, state, isAnimating);

    const prevAcceptedLive = this.lastAcceptedLiveSpot;
    let tablePlan;
    let liveForward = false;
    if (state.spot.live) {
      const relation = classifyLiveProgress(this.liveHighWater, state.spot.live);
      tablePlan = planTableAnimations(
        this.lastAcceptedLiveSpot,
        state.spot,
        state.reducedMotion,
        this.liveHighWater,
      );
      if (relation === 'forward') {
        liveForward = true;
        this.liveHighWater = tablePlan.highWater ?? getLiveProgressMark(state.spot.live);
        this.lastAcceptedLiveSpot = state.spot;
      }
    } else {
      tablePlan = planTableAnimations(prevState.spot, state.spot, state.reducedMotion, null);
      this.liveHighWater = null;
      this.lastAcceptedLiveSpot = null;
    }

    this.lastState = state;
    this.characters.setReducedMotion?.(state.reducedMotion);

    const shouldPlayTableAnims =
      !state.reducedMotion && tablePlan.mode === 'animate' && tablePlan.animations.length > 0;
    const needsTableSnap =
      state.reducedMotion && (this.tabletop.hasActiveAnimations?.() ?? false);

    if (plan.kind === 'none' && !plan.needsRender && !shouldPlayTableAnims && !needsTableSnap) {
      return;
    }

    if (tablePlan.mode === 'snap' || shouldPlayTableAnims || state.reducedMotion) {
      this.tabletop.snapAnimations?.();
    }

    const nextRivalOrder = getTableRivalOrder(state.spot);
    const nextSeatCount = getTableSeatCount(state.spot);
    const orderChanged =
      nextRivalOrder.length !== this.currentRivalOrder.length ||
      nextRivalOrder.some((id, idx) => id !== this.currentRivalOrder[idx]);
    if (orderChanged || nextSeatCount !== this.currentSeatCount) {
      this.currentRivalOrder = nextRivalOrder;
      this.currentSeatLayouts = computeSeatLayouts(nextRivalOrder);
      this.currentSeatCount = nextSeatCount;
      this.syncRoomChairs(nextRivalOrder, this.currentSeatLayouts);
    }

    this.tabletop.updateSpot(state.spot);
    this.tabletop.updateHighlight(getEffectiveHighlight(state.spot, state.highlight));
    this.syncCharacters(state.spot, this.currentRivalOrder, this.currentSeatLayouts);

    if (state.spot.live) {
      this.characters.setRivalMood?.('nong', { tilt: state.spot.live.nongTilted ? 1 : 0 });
      this.applyLiveTargets(state);
      if (liveForward) {
        this.dispatchPublicLiveReactions(prevAcceptedLive, state.spot);
      }
      this.characters.update?.(0, this.buildLiveFrameContext(performance.now() / 1000, state));
    }

    if (shouldPlayTableAnims) {
      this.tabletop.playAnimations?.(tablePlan.animations, performance.now());
    }

    const nextPose = resolveTargetPose(state, this.currentSeatLayouts);
    const tabletopActive = this.tabletop.hasActiveAnimations?.() ?? false;
    const figuresActive =
      Boolean(state.spot.live) &&
      !state.reducedMotion &&
      (this.characters.hasActiveTransitions?.() ?? false);

    switch (plan.kind) {
      case 'snap':
        if (state.reducedMotion || (!tabletopActive && !figuresActive)) {
          this.snapToState(state.phase, this.currentSeatCount, nextPose);
        } else {
          this.snapCameraAndPose(state.phase, this.currentSeatCount, nextPose);
          this.renderOnce();
          this.ensureAnimationLoop();
        }
        return;
      case 'animate-phase':
        this.startPhaseTransition(state.phase, this.currentSeatCount, nextPose);
        return;
      case 'animate-pose':
        this.startPoseTransition(nextPose);
        return;
      case 'none':
        if (tabletopActive || figuresActive) {
          this.renderOnce();
          this.ensureAnimationLoop();
        } else if (this.activeRafId === null) {
          this.renderOnce();
        }
        return;
    }
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.cancelTransition();
    this.tabletop.snapAnimations?.();

    if (this.resizeRafId !== null) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = null;
    }

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
    delete (canvas as HTMLCanvasElement & { __drill3dInfo?: () => SceneRenderStats }).__drill3dInfo;

    this.characters.dispose?.();
    disposeObject3DResources(this.scene);
    releaseShared();
    this.renderer.dispose();

    if (canvas.parentNode === this.container) {
      this.container.removeChild(canvas);
    }
  }
}

export interface ManagedSceneController {
  update(state: SceneControllerState): void;
  dispose(): void;
}

export function disposeManagedController(
  controllerRef: { current: ManagedSceneController | null },
): boolean {
  const active = controllerRef.current;
  if (!active) {
    return false;
  }
  controllerRef.current = null;
  active.dispose();
  return true;
}

export function createManagedSceneController(options: {
  container: HTMLElement;
  controllerRef: { current: ManagedSceneController | null };
  initialState: SceneControllerState;
  isCancelled: () => boolean;
  onWebglFailed: () => void;
  createController?: (
    container: HTMLElement,
    initialState: SceneControllerState,
    onContextLost: () => void,
  ) => ManagedSceneController;
}): void {
  if (options.isCancelled()) {
    return;
  }

  let failedDuringInit = false;
  const factory =
    options.createController ??
    ((el, state, onContextLost) => new DrillSceneController(el, state, onContextLost));

  try {
    const created = factory(options.container, options.initialState, () => {
      failedDuringInit = true;
      if (!options.isCancelled()) {
        disposeManagedController(options.controllerRef);
        options.onWebglFailed();
      }
    });

    if (options.isCancelled() || failedDuringInit) {
      if (options.controllerRef.current === created) {
        options.controllerRef.current = null;
      }
      created.dispose();
      return;
    }

    options.controllerRef.current = created;
  } catch {
    if (!options.isCancelled()) {
      disposeManagedController(options.controllerRef);
      options.onWebglFailed();
    }
  }
}
