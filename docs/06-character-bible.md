# Accate Trainer — Character bible 3D (v2, P4a)

> Trạng thái: **BẢN NHÁP chờ Control review, rồi chủ sản phẩm duyệt qua sheet** `docs/assets/character-bible-sheet.svg`.
> Người dựng: P4b (Gemini 4 Neon: shared rig, Đá, Sói, Điên, nâng cấp Cá, Cáo, Nóng) và P4c (Gemini 4 Hydrogen: Đại gia, Thỏ, Bẫy).
> Nguồn: spec §4.1, §4.1.1, §11.1; D49; AC V1–V8; `profiles.ts`; `RivalAvatar.tsx`; `buildCharacters.ts`, `motion.ts`, `sceneController.ts`, `palette.ts`, `tableMotion.ts` (main `15023e4`).

Quy ước trong tài liệu:
- **Đơn vị bàn (u)**: đơn vị của scene hiện tại. Felt `Rx 2.02 × Rz 1.24`, rail ngoài `2.28 × 1.50`, mặt rail `y = 0.117`, sàn `y = -0.82`. Ước lượng 1 u ≈ 0.6 m; nhân vật là kiểu "đầu to" (đầu ≈ 1/2.2 chiều cao khi ngồi).
- **Figure local space** giữ đúng khung của code hôm nay: gốc tại vị trí ghế, `y = 0` ngang mặt felt, **+Z hướng vào tâm bàn** (mặt nhân vật nhìn về +Z). Tay nghỉ trên rail ở `y ≈ 0.168`, `z ≈ 0.39–0.44`. Trái/phải luôn gọi theo **phía của nhân vật** (xem §1.1).
- "**Phải**" (MUST) là điều reviewer kiểm. "Nên" là gợi ý.

---

## 0. Đọc nhanh: hôm nay có gì, cái gì trông rẻ

Đo bằng `vite-node` trên `buildCharacters()` của main `15023e4`:

| Nhóm | Mesh (≈ draw call) | Tam giác | `castShadow` | Material riêng |
|---|---:|---:|---:|---:|
| Cá | 42 | 13 516 | 14 | 12 |
| Cáo | 43 | 9 290 | 15 | 13 |
| Nóng | 46 | 12 024 | 15 | 14 |
| Hero (tay) | 18 | 4 984 | 8 | 3 |

**Cái đang tốt, giữ lại:**
- `createTaperedSleeveGeometry` + `addSculptedHand` (cũ, nay đã gỡ `addSculptedHand`): tay áo thuôn, cổ tay liền, bàn tay đặt trên rail không xuyên. Giữ ý tưởng, đổi sang rig 2 đốt (§1.2).
- `createLeanWrapper` (cũ, nay đã gỡ): pivot nghiêng ở điểm tì tay trên rail nên tay không trượt khi chồm. Giữ cho "planted lean".
- Đầu Cá (vây lưng, vây má, môi chữ O), đầu Cáo (tai nhọn có chóp sẫm, má xù kem), đầu Nóng (ấm có quai và vòi, nắp xoay, hơi nước) có **silhouette mạnh**. Giữ hình, chỉ tối ưu và chỉnh màu.
- Mọi pose chỉ đi theo **thông tin công khai** (thứ tự lượt, street). Giữ nguyên làm luật cứng (§4.4).

**Cái trông rẻ hoặc không mở rộng được lên 9 người:**
1. Cả ba dùng chung **một thân** (`torsoGeo` lathe, cùng vai, cùng tay nghỉ). Ở 10 ghế, thân giống hệt nhau làm các nhân vật trông như một con rối thay đầu.
2. Mắt, mày, nắp là mesh rời, mỗi cái một draw call; material tạo mới cho từng nhân vật. 9 người × ~45 mesh ≈ 400 draw call chỉ riêng nhân vật, cộng ~135 lượt vẽ shadow: quá tải cho điện thoại tầm trung.
3. Biểu cảm chỉ có 1 tham số mỗi người (`caLidOffset`, `caoBrowLift`, `nongBrowTilt`…). Không có miệng thay đổi, không có phản ứng theo hành động.
4. Tay luôn bất động trên rail. Không có reach tới chip/bài, nên bet/fold không có chuyển động người.
5. Không có chớp mắt, thở hay fidget thật sự. Chuyển động chỉ là lerp giữa vài pose cứng.
6. Nóng màu đỏ **ngay cả khi bình thường**, trong khi avatar 2D bình thường có mặt da `#f0cba4` và chỉ đỏ `#e26252` khi tilt. Tilt vì thế khó đọc (xem §3.9).
7. `CharacterPoseState` có field cứng theo tên (`caLean`, `caoBrowLift`…), không mở rộng được.

---

## 1. Shared rig

P4b làm **một lần** trong file mới `src/ui/drill3d/scene/figures/rivalRig.ts` (và `figures/sharedFigureResources.ts`). Mỗi nhân vật là một file `figures/<rivalId>.ts` chỉ khai báo **thông số + hình đầu + props**, gọi `buildRivalRig(spec)`. P3 đã có registry `buildRivalFigure(rivalId, seatLayout)`; P4b/P4c chỉ thêm entry vào registry đó.

### 1.1 Kiểu dữ liệu chính

```ts
import type * as THREE from 'three';
import type { RivalId } from '../../../../engine';

export type FigureExpression =
  | 'neutral' | 'focused' | 'happy' | 'annoyed' | 'scared' | 'smug' | 'angry';

export type FigureReactionKind =
  | 'check' | 'call' | 'bet' | 'raise' | 'fold' | 'all-in'
  | 'win' | 'lose' | 'declare';           // declare = hô trước lượt (spec §3.4)

export type MouthShape = 'flat' | 'smile' | 'grin' | 'frown' | 'o' | 'smirk';

/** Các khớp. Mỗi khớp là một THREE.Group; mesh gắn vào khớp là rigid (không skinning). */
export interface RivalFigureJoints {
  readonly root: THREE.Group;        // seat transform (P3 đặt position + rotation.y)
  readonly hips: THREE.Group;        // (0, -0.30, 0) — trên đệm ghế; Điên nâng lên
  readonly spine: THREE.Group;       // (0, -0.12, 0) con của hips — lean X, twist Y
  readonly chest: THREE.Group;       // (0, 0.12, 0) con của spine — thở (scale), nhún vai
  readonly neck: THREE.Group;        // (0, 0.24, 0.03) con của chest
  readonly head: THREE.Group;        // (0, 0.06, 0) con của neck — look-at yaw/pitch, nghiêng Z
  readonly lids: THREE.Group;        // con của head — cả hai mi trong 1 mesh, chớp = dịch Y + scale Y
  readonly browL: THREE.Group;       // con của head — xoay Z + dịch Y
  readonly browR: THREE.Group;
  readonly mouth: THREE.Group;       // con của head — chứa 6 MouthShape, chỉ 1 visible
  readonly upperArmL: THREE.Group;   // vai (∓0.27·w, 0.24, 0.01) con của chest
  readonly foreArmL: THREE.Group;    // khuỷu, con của upperArmL
  readonly handL: THREE.Group;       // cổ tay, con của foreArmL
  readonly upperArmR: THREE.Group;
  readonly foreArmR: THREE.Group;
  readonly handR: THREE.Group;
  readonly props: RivalPropSlots;
}

/** Slot gắn props. Slot "table" không là con của thân: nó đứng yên trên rail. */
export interface RivalPropSlots {
  readonly head: THREE.Group;        // mũ, tóc, kính (con của head)
  readonly mouth: THREE.Group;       // xì gà, tăm (con của head, ở khoé miệng phải)
  readonly handL: THREE.Group;       // vật cầm tay trái (cốc, đồng xu)
  readonly handR: THREE.Group;
  readonly wristL: THREE.Group;      // đồng hồ, băng cổ tay, nhẫn (con của handL)
  readonly chest: THREE.Group;       // khăn túi áo, dây chuyền
  readonly table: THREE.Group;       // trên rail, con của root (cốc trà đá, bát hạt)
}
```

**Lưu ý trục trái/phải:** nhân vật quay mặt về `+Z`, nên **tay trái của nhân vật nằm ở `+X` local** và tay phải ở `-X` (trong code hôm nay, `armMeshL`/`handXL = -0.21` đặt tên theo phía người xem, ngược với quy ước này). Tài liệu này gọi `L`/`R` theo **phía của nhân vật**. P4b phải ghi một dòng comment chốt quy ước này ở đầu `rivalRig.ts`, đổi tên các biến cũ cho khớp, và dùng thống nhất. Nóng: vòi ấm hôm nay ở `+X` local (bên trái của nhân vật, bên phải của người xem đối diện); giữ nguyên vị trí.

### 1.2 Thân và tay

- **Thân** là 1 lathe (24 segment, LOD1: 16) với profile do `RivalBodySpec` quyết định, không còn dùng chung một `torsoGeo` cứng:

```ts
export interface RivalBodySpec {
  readonly width: number;        // nhân bề ngang vai/ngực, 1 = thân hôm nay
  readonly height: number;       // nhân chiều cao thân
  readonly depth: number;        // nhân bề dày (bụng)
  readonly waist: number;        // nhân bán kính eo so với ngực (V-taper < 1, bụng > 1)
  readonly hipsLift: number;     // u, nâng hông khỏi đệm (Điên = 0.14)
  readonly restLean: number;     // rad, + = chồm vào bàn
  readonly shoulderDrop: number; // u, + = vai xệ; - = vai nhún lên (Thỏ)
  readonly neckLength: number;   // u, mặc định 0.24
  readonly armRest: 'rail' | 'folded' | 'elbows' | 'steeple' | 'mug' | 'one-hand-rail';
}
```

- **Tay 2 đốt**: `upperArm` dài `0.20·w`, `foreArm` dài `0.20·w`, mỗi đốt là một lathe thuôn 10 segment (LOD1: 8) với một cầu khớp khuỷu cùng màu che chỗ nối. Bàn tay = palm + 4 ngón + ngón cái **merge thành 1 mesh** (dùng lại số đo từ `addSculptedHand` cũ, đã gỡ).
- **IK**: two-bone analytic (định lý cos) trong mặt phẳng tay, pole hướng `(±1, -0.4, -0.3)` để khuỷu luôn chĩa ra ngoài-xuống. Không dùng thư viện IK.
- **Tay nghỉ** (`armRest = 'rail'`) phải trùng vị trí hôm nay (`handY 0.168`, `handX ∓0.21`, `handZ 0.39`) để không phá test chiếu hình đã có.
- Mọi điểm của tay và bàn tay khi nghỉ phải có `y ≥ 0.125` (trên mặt rail 0.117), như ràng buộc hiện tại.

### 1.3 Pose API

```ts
export interface FigurePoseTarget {
  /** rad, + = chồm vào bàn. Clamp [-0.18, +0.30]. Cộng với restLean. */
  readonly lean: number;
  /** rad, xoay hông/ngực về phía mục tiêu. Clamp ±0.35. */
  readonly twist: number;
  /** Điểm world để nhìn. null = nhìn tâm felt. */
  readonly lookAt: THREE.Vector3 | null;
  /** Với tới một điểm world (chip, ô bet, bài). null = về tay nghỉ. */
  readonly reachL: FigureReach | null;
  readonly reachR: FigureReach | null;
  readonly cardHold: 'none' | 'cover' | 'peek';
}

export interface FigureReach {
  readonly target: THREE.Vector3;  // world
  readonly weight: number;         // 0..1, blend giữa tay nghỉ và target
  readonly palm: 'down' | 'push' | 'flick' | 'up' | 'point';
}
```

- **lookAt**: head yaw clamp ±0.9 rad, pitch [-0.35, +0.45]; phần vượt clamp chuyển sang `twist` (tối đa 0.35) rồi mới cắt. Mắt (pupil trong mesh head) **không** xoay riêng để giữ draw call; mắt "nhìn" bằng head. Ngoại lệ: Thỏ và Điên có pupil riêng (xem từng sheet) nếu còn budget.
- **Tốc độ quay đầu** theo nhân vật (`gazeTurnSec`, §3). Easing: critically damped spring (`k` từ `gazeTurnSec`), không lerp tuyến tính.
- **reach**: target luôn là điểm do P3 cấp cho ghế: `betPos`, `stackPos`, `cardPos`, `muckPos`. Không có target tự do.
- **cardHold**:
  - `'none'`: tay nghỉ.
  - `'cover'`: lòng bàn tay úp **trên** lá bài của ghế (cao `+0.035` trên felt), không chạm.
  - `'peek'`: tay tới `cardPos`, nhấc góc lá ≤ 0.25 rad trong 400 ms, **chỉ thấy lưng bài**. Cần hook của tabletop `setSeatCardLift(seatId, 0..1)`. Nếu P4b không kịp, `'peek'` rơi về `'cover'`. Nhân vật **không bao giờ** sở hữu mesh lá bài thật; mesh bài vẫn do `buildTabletop`/`tableMotion` quản lý.

### 1.4 Expression API

```ts
export interface FigureExpressionState {
  readonly expression: FigureExpression;
  readonly weight: number;            // 0..1, blend từ neutral
}

export interface RivalFigure {
  readonly rivalId: RivalId;
  readonly joints: RivalFigureJoints;
  setPoseTarget(target: Partial<FigurePoseTarget>): void;
  setExpression(expression: FigureExpression, opts?: { weight?: number; holdMs?: number }): void;
  /** Phát phản ứng, trả về thời lượng ms. Không bao giờ block game flow. */
  playReaction(kind: FigureReactionKind, ctx: FigureReactionContext): number;
  /** Chỉ Nóng dùng; các nhân vật khác no-op. 0 = bình thường, 1 = tilt. */
  setMood(mood: { tilt: 0 | 1 }): void;
  setReducedMotion(on: boolean): void;
  update(dtSec: number, frame: FigureFrameContext): void;
  dispose(): void;
}

export interface FigureFrameContext {
  readonly timeSec: number;
  readonly activeSeatHead: THREE.Vector3 | null;   // đầu người đang tới lượt (world)
  readonly lastAggressorHead: THREE.Vector3 | null;// người bet/raise gần nhất trong street (công khai)
  readonly heroHead: THREE.Vector3;
  readonly potCenter: THREE.Vector3;
  readonly boardCenter: THREE.Vector3;
  readonly ownSeat: { betPos: THREE.Vector3; stackPos: THREE.Vector3; cardPos: THREE.Vector3; muckPos: THREE.Vector3 };
  readonly isHeroDecision: boolean;
  readonly seatCount: number;                      // 4..10, chọn biên độ và LOD
  readonly reducedMotion: boolean;
}

export interface FigureReactionContext {
  readonly frame: FigureFrameContext;
  readonly amount?: number;       // chip đẩy ra, chỉ để chọn biên độ (lớn/nhỏ)
  readonly isAllInSized?: boolean;
}
```

**Bảng biểu cảm chung** (giá trị ở weight 1, trước khi nhân `expressiveness` của nhân vật):

| Expression | browTilt (rad, + = đầu trong cụp xuống) | browLift (u) | lids (0 mở, 1 nhắm) | mouth | head pitch (rad) | lean thêm (rad) |
|---|---:|---:|---:|---|---:|---:|
| neutral | 0 | 0 | 0.10 | flat | 0 | 0 |
| focused | +0.12 | -0.006 | 0.30 | flat | +0.06 | +0.04 |
| happy | -0.10 | +0.010 | 0.15 | smile | -0.04 | -0.02 |
| annoyed | +0.18 | -0.004 | 0.35 | frown | +0.03 | -0.04 |
| scared | -0.28 (đầu trong nhướn) | +0.016 | 0.00 | o | -0.06 | -0.08 |
| smug | L +0.10 / R -0.18 (lệch) | R +0.012 | 0.40 | smirk | -0.05 | -0.05 |
| angry | +0.42 | -0.012 | 0.30 | frown | +0.08 | +0.08 |

- Đổi expression: blend 180 ms (brow, lids) và đổi mouth ở mốc 50 % (mouth là swap visibility, không morph).
- **Neutral riêng của từng người** (cột mouth của `neutral` bị ghi đè): Điên `grin`, Bẫy `smirk`, Cá `o` nhỏ (môi cá), còn lại `flat`. Lids nghỉ của Bẫy 0.35 (lim dim).
- `expressiveness` nhân vào mọi cột số: Đá 0.35, Bẫy 0.5, Cáo 0.6, Đại gia 0.7, Sói 0.8, Nóng 0.8 (tilt 1.0), Thỏ 0.9, Cá 0.9, Điên 1.0.
- Nhân vật không có mày rõ (Cá) dùng `lids` + head pitch thay cho brow; nhân vật đeo kính đen (Đại gia) dùng mày nhô trên gọng + miệng + đầu.

### 1.5 Vật liệu dùng chung

**Một bộ material cho cả 9 người**, tạo một lần trong `createSharedFigureResources()`:

| Material | Kiểu | Dùng cho |
|---|---|---|
| `figureMatte` | `MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0 })` | da, lông, vải, mắt, miệng: ~90 % bề mặt |
| `figureSheen` | `MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.30 })` | vàng, đồng thau, kính đen, lon nước, nhẫn |
| `figureFx` | `MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false })` | hơi nước Nóng, đầu xì gà, tia điện Điên |
| `figureOutline` | `MeshBasicMaterial({ color: 0x2a211c, side: THREE.BackSide })` | inverted-hull viền đầu (xem dưới) |

- Màu lấy từ **vertex color**: helper `paint(geo, hex)` ghi attribute `color` trước khi merge. Vì vậy một mesh merge được nhiều màu mà vẫn 1 draw call.
- **Riêng Nóng** có thêm `nongShellMat` (không vertexColors) cho vỏ ấm, để đổi màu tilt bằng `material.color.lerpColors(normal, tilt, t)`.
- **Tông da và lông chuẩn** (đặt trong `palette.ts` dưới `FIGURE_COLORS`):

| Token | Hex | Ai |
|---|---|---|
| `skinFair` | `#f3d5b5` | (Hero 2D, để tham chiếu) |
| `skinPeach` | `#f6c7a8` | Điên |
| `skinWarm` | `#f0cba4` | Đại gia; vỏ ấm Nóng bình thường |
| `skinCream` | `#ecd2b8` | Bẫy |
| `stoneGrey` | `#7c8a85` | Đá |
| `furFish` | `#62bcdc` | Cá |
| `furFox` | `#e5883e` | Cáo |
| `furWolf` | `#a9aec8` | Sói |
| `furRabbit` | `#f3f5ef` | Thỏ |

- **Fabric folds rẻ** (không normal map, không texture):
  1. **Silhouette**: profile lathe có eo thắt, vạt áo loe nhẹ, cổ áo là một vòng riêng.
  2. **Displacement lúc build**: với geometry vải, dời đỉnh theo normal `0.004–0.008 u × sin(...)` ở 3 vòng quanh khuỷu, 2 vòng ở eo, một nêm dưới nách. Làm một lần khi build, không chạy mỗi frame.
  3. **Vertex AO**: nhân màu `0.82` ở nếp (khuỷu trong, nách, dưới cổ áo, đường thắt lưng), `0.90` cho mặt hướng xuống (`normal.y < -0.3`), `1.04` (clamp) cho đỉnh vai.
  4. **Đường may, viền**: một vòng đỉnh tối `0.85` ở cổ tay áo, mép cổ áo, mép vạt áo khoác.
- **Viền đầu (inverted hull)**: copy *geometry* của mesh head (không copy buffer), mesh mới dùng `figureOutline`, scale `1.035` quanh tâm đầu. Bắt buộc cho đầu sáng màu (Đại gia, Thỏ, Bẫy, Nóng bình thường) ở mọi số ghế, và cho tất cả ở 7–10 ghế. Lý do: đầu sáng trên nền tường kem `#f3e8d4` chỉ đạt tương phản ≈ 1.0–1.3 (xem từng sheet).

### 1.6 Merge geometry

Merge bằng `mergeGeometries` từ `three/examples/jsm/utils/BufferGeometryUtils.js` (nằm trong package `three`, không tải ngoài). Trước khi merge: `toNonIndexed()` mọi phần, đảm bảo có đủ `position`, `normal`, `uv`, `color`.

| Mesh sau merge | Gồm | Material | Gắn vào khớp |
|---|---|---|---|
| `base` | hông, đùi, phần thân dưới mép bàn | figureMatte | hips |
| `torso` | thân, cổ áo, vạt, nút, cà vạt, vai, dây chuyền, khăn túi | figureMatte | chest |
| `upperArmL/R` | bắp tay + cầu khuỷu | figureMatte | upperArm |
| `foreArmL/R` | cẳng tay, cổ tay áo, bàn tay, nhẫn | figureMatte | foreArm |
| `head` | sọ, mõm, tai, tóc, mũ, mắt (lòng trắng + đồng tử), mũi, má | figureMatte | head |
| `headSheen` | phần kim loại/kính trên đầu (nếu có) | figureSheen | head |
| `lids` | hai mi | figureMatte | lids |
| `browL`, `browR` | từng mày | figureMatte | brow |
| `mouth` | 6 mesh miệng, 1 visible | figureMatte | mouth |
| `prop` | props tĩnh của slot `table` | figureMatte/Sheen | props.table |
| `fx` | hơi nước, tàn xì gà, tia điện | figureFx | slot tương ứng |
| `outline` | hull của head | figureOutline | head |

- Mesh ẩn (`visible = false`) không tốn draw call; 5 miệng không dùng luôn ẩn.
- **Không merge xuyên khớp.** Thứ gì phải chuyển động riêng thì là mesh riêng.
- Geometry template dùng lại giữa các nhân vật (bàn tay, nhãn cầu, khớp khuỷu) được cache theo key trong shared resources; buffer sau merge là của từng nhân vật.

### 1.7 Tương thích với `CharactersRig` hiện tại

Giữ nguyên chữ ký của 3 thành viên cũ, thêm thành viên mới:

```ts
export interface CharactersRig {
  readonly root: THREE.Group;                                              // giữ
  readonly applyPose: (pose: CharacterPoseState) => void;                 // giữ (Drill legacy)
  readonly setOccupiedRivals: (occupiedRivals: readonly SceneRival[]) => void; // giữ, SceneRival = RivalId (P3)
  // mới:
  readonly figures: ReadonlyMap<RivalId, RivalFigure>;
  readonly setSeatLayouts: (layouts: readonly SeatLayout[]) => void;      // P3 gọi khi số ghế đổi
  readonly react: (rivalId: RivalId, kind: FigureReactionKind, ctx?: Partial<FigureReactionContext>) => void;
  readonly setRivalMood: (rivalId: RivalId, mood: { tilt: 0 | 1 }) => void;
  readonly update: (dtSec: number, frame: Omit<FigureFrameContext, 'ownSeat'>) => void;
  readonly dispose: () => void;
}
```

Thay đổi chính xác:
1. `buildCharacters.ts`: `buildCaCharacter`, `buildCaoCharacter`, `buildNongCharacter` cũ (đã gỡ khỏi `characterBuilders.ts`) chuyển thành `figures/ca.ts`, `figures/cao.ts`, `figures/nong.ts` trên rig mới. Hình đầu giữ, thân dùng `RivalBodySpec`. `buildHeroPresence` **không đổi**.
2. `applyPose(pose: CharacterPoseState)` vẫn nhận kiểu cũ. Adapter `legacyPoseToTargets(pose)` map `caLean → figures.ca.lean`, `caHeadRotY/X → lookAt` (tính từ yaw/pitch), `caoBrowLift → browLift`, `nongLidTilt/nongSteamScale/nongBrowTilt → Nóng`. Drill 3 phase (`arrival/decision/review`) vì vậy giữ nguyên hình như hôm nay.
3. `motion.ts`: `getLiveCharacterPose` được thay bằng `computeLiveFigureTargets(seats, activeSeat, heroActive, street): Map<RivalId, Partial<FigurePoseTarget>>`, tổng quát cho N ghế, cùng luật "chỉ thông tin công khai". `CharacterPoseState` còn lại làm kiểu legacy cho Drill.
4. `sceneController.ts`: phần lerp `MutableCharacterPoseState` (các dòng quanh 84–95, 329–408) chỉ còn chạy cho Drill. Live table gọi `characters.update(dt, frame)` mỗi frame; mỗi figure tự ease. Khi engine phát hành động của rival, controller gọi `characters.react(...)` **cùng lúc** với `tableMotion` lên kế hoạch chip/bài; không chờ nhau.
5. Nóng tilt: controller đọc cờ tilt công khai của Nóng từ snapshot (đã có cho avatar 2D: `isTilted`) và gọi `setRivalMood('nong', { tilt })`.

---

## 2. Budgets

### 2.1 Tam giác và draw call

| Mục | LOD0 (4–6 ghế) | LOD1 (7–10 ghế) |
|---|---:|---:|
| Tam giác / nhân vật (gồm props, không gồm outline) | ≤ 6 000 | ≤ 3 500 |
| Draw call / nhân vật khi nghỉ (main pass) | ≤ 12 | ≤ 12 |
| Draw call / nhân vật lúc có fx (Nóng tilt, xì gà, Điên all-in) | ≤ 14 | ≤ 14 |
| Mesh `castShadow` / nhân vật | ≤ 4 (`torso`, `head`, `foreArmL/R`) | ≤ 2 (`torso`, `head`) |
| Material riêng / nhân vật | 0 (Nóng: 1) | 0 (Nóng: 1) |
| **Tổng 9 rival** | ≤ 54k tris, ≤ 126 calls, ≤ 36 shadow calls | **≤ 32k tris, ≤ 126 calls, ≤ 18 shadow calls** |

- LOD chọn **lúc build** theo `seatCount` (segment lathe/sphere thấp hơn), không đổi LOD theo khoảng cách mỗi frame. Khi số ghế đổi, P3 build lại.
- Mục tiêu cả frame ở 10 ghế trên điện thoại tầm trung (Snapdragon 7-series / Apple A13 trở lên): **≥ 30 fps**, desktop 60 fps; nhân vật chiếm ≤ 45 % draw call của frame. P3 báo số `renderer.info.render.calls` và triangle ở 10 ghế; P4b đo lại sau khi thay và ghi vào report.
- So với hôm nay (≈ 44 mesh, ≈ 11.6k tris, ≈ 15 shadow mesh mỗi người) đây là giảm ~3.6× draw call và ~2× tam giác ở LOD0.

### 2.2 Texture

- **Chỉ procedural canvas, không tải file** (D49). Nhân vật dùng vertex color, **mặc định không có texture nào**.
- Cho phép tối đa **một** canvas dùng chung `figureDetail` 256 × 256 nếu thật cần (sọc áo Điên, nhãn lon, đai xì gà). Không có chữ đọc được trên props.
- Mặt (mắt, mày, miệng) là geometry, không phải texture, để nét ở mọi khoảng cách.

### 2.3 Shadow

- Vẫn **một** đèn đổ bóng (`tableSpot`, map 1024²). Không thêm đèn shadow.
- `castShadow` theo bảng 2.1. Props, mi, mày, miệng, fx, outline: `castShadow = false`.
- `receiveShadow`: chỉ `torso` và `base`. **Head không receive** (tránh shadow acne trên mặt ở map 1024).
- Bóng tay trên felt khi reach là tín hiệu tốt: ở LOD0 giữ `foreArm` cast; ở LOD1 bỏ.

### 2.4 Reduced motion

Khi `reducedMotion = true`:

| Tắt | Giữ |
|---|---|
| Thở, chớp mắt, fidget, gaze tracking (đầu cố định nhìn tâm felt) | Pose nghỉ riêng của từng người (silhouette không đổi) |
| Mọi tween phản ứng, reach của tay, nhún, lắc đầu | Expression đổi **tức thời** khi có sự kiện, giữ 900 ms rồi về neutral |
| Hơi nước bay, nắp ấm rung, tàn xì gà nhấp nháy, tia điện Điên | Nóng tilt: màu đỏ, mày, miệng đổi **tức thời**; hơi nước hiện 2 cụm **đứng yên** |
| Điên nhổm lên thêm khi all-in | Điên vẫn ở tư thế nửa đứng (là silhouette, không phải chuyển động) |

Đây là "chuyển động tối thiểu" của V7: thông tin (ai vừa làm gì, Nóng đang tilt) vẫn đọc được qua biểu cảm tĩnh; chip và bài vẫn do `tableMotion` lo theo luật reduced motion của nó.

---

## 3. Sheet từng nhân vật

Bảng silhouette tổng (đọc ở 10 ghế, 320 px):

| | Dáng thân | Cao đầu (đỉnh, u) | Tư thế | Đầu | Đỉnh đầu | Khác 8 người kia ở |
|---|---|---:|---|---|---|---|
| Đá | vuông, vai rộng, thẳng | 0.90 | thẳng lưng, tay khoanh trên rail | khối đá nhiều mặt, **đỉnh phẳng** | phẳng | đầu góc cạnh duy nhất, đỉnh bằng, khoanh tay |
| Cá | tròn, bụng, vai xệ | 0.96 (vây) | ngả ra sau, thoải mái | bầu tròn | **vây lưng như mào** | mào vây + 2 vây má xoè ngang |
| Cáo | mảnh, cao | 1.02 (tai) | thẳng, hơi chồm | tam giác, mõm nhọn | **2 tai tam giác dựng** | thân hẹp nhất trong nhóm đầu thú, tai tam giác đứng |
| Sói | chữ V, vai rộng nhất nhóm thú | 0.84 | **chồm thấp, tì khuỷu** | mõm dài, bờm cổ | 2 tai **ngả ra sau** | đầu thấp nhất, vai to, bờm xù ở cổ |
| Điên | thon | **1.20** | **nửa đứng**, chồm mạnh | người, tóc dựng | **tóc nhọn tua tủa** | cao nhất, duy nhất nhổm khỏi ghế |
| Đại gia | **to tròn nhất** | 1.00 | ngả ra sau như ngai | người, kính đen | **mũ fedora vành rộng** | đầu rộng nhất (vành 0.62), thân to nhất |
| Thỏ | **nhỏ nhất**, co | 0.72 (đầu) / 1.12 (tai) | co vai, ngồi lùi, ôm cốc | tròn nhỏ | **2 tai dài mảnh** | thân nhỏ nhất, 2 "ăng-ten" song song |
| Bẫy | thon | 0.88 | **ngả sau, chụm tay** trước ngực | người, kính dải tối | **mũ nồi có lưỡi trai** | lưỡi trai lệch về trước, tay chụm |
| Nóng | trung bình, căng | 1.10 (quai) | hơi chồm, căng | **ấm trà** | **quai cung + vòi** | quai vòm và vòi lệch một bên |

Quy tắc phân biệt: không có 2 nhân vật nào trùng **cả** hình đỉnh đầu **lẫn** tư thế. Ba cặp dễ lẫn và cách tách:
- **Cáo vs Sói** (đều tai nhọn): Cáo tai dựng thẳng, thân hẹp, ngồi thẳng; Sói tai ngả sau 35°, có bờm cổ, vai rộng 1.18, đầu thấp vì chồm tì khuỷu.
- **Thỏ vs Cáo** (đều tai cao): tai Thỏ là 2 thanh bầu dục dài mảnh, song song, đầu tai tròn; tai Cáo là tam giác chân rộng. Thỏ nhỏ và co, Cáo thẳng.
- **Đại gia vs Bẫy** (đều có mũ): fedora vành tròn rộng, đối xứng, màu kem; mũ nồi Bẫy màu tím sẫm, sát đầu, lưỡi trai chỉ chìa về trước.

Mọi số đo props là **u**. Mọi timing là ms trừ khi ghi khác.

---

### 3.1 Đá — Tight-passive (Nit)

**Tính cách:** Ông chú kiệm lời, chỉ vào ván khi bài thật sự đẹp và gần như không bluff (`continueThreshold 0.48`, `aggressionFreq 0.18`, `bluffFreq 0.01`); "Đá" = vững như đá, lạnh như trà đá.

**Silhouette:** thân vuông (`width 1.12, height 1.0, depth 0.95, waist 1.0`), lưng thẳng tuyệt đối (`restLean 0`), `armRest: 'folded'`: hai cẳng tay khoanh nằm ngang trên rail, bàn tay giấu dưới khuỷu đối diện. Đầu là **khối đá nhiều mặt** (icosahedron detail 0, kéo dãn `1.15 × 1.0 × 0.95`, cắt phẳng đỉnh ở `y` local 0.20) giống đa giác 6 cạnh của avatar 2D. Không tai, không tóc: đỉnh đầu phẳng là dấu hiệu nhận diện. Mắt là 2 vạch ngang ngắn, miệng 1 vạch (đúng 2D).

**Palette** (2D: nền `#3e4a47`, vòng `#9cb0aa`, mặt `#7c8a85`, viền `#cdd8d3`, nét `#1d2422`):

| Phần | Hex |
|---|---|
| Đầu đá | `#7c8a85`; cạnh vát sáng `#cdd8d3` (vertex color trên các cạnh) |
| Mắt, mày, miệng | `#1d2422` |
| Áo (cardigan len) | `#3e4a47` |
| Cổ áo sơ mi trong (accent) | `#9cb0aa` |
| Tay (đá) | `#8d9a95` |
| Props | ly thuỷ tinh `#d9ecef`, trà `#b5651d`, đá viên `#eef6f7` |

Tương phản: đầu/felt 1.4 (thấp) → cạnh sáng `#cdd8d3` và viền đầu bắt buộc ở ≥ 7 ghế; áo/tường 7.6, đầu/áo 2.6.

**Props:**
1. **Ly trà đá** ở slot `table`, bên phải nhân vật trên rail: trụ `r 0.035, h 0.09`, trà là trụ trong `r 0.031, h 0.07`, 3 khối đá `0.018³`. ≤ 220 tris.
2. **Kính lão** xếp gọn ở túi áo (slot `chest`): 2 vòng torus `r 0.022` nằm ngang. ≤ 120 tris.

**Idle:** thở 10 lần/phút, biên độ chest scale Y 0.008. Chớp mắt mỗi 5–8 s, 140 ms. Fidget mỗi 12–18 s: nhấc ly trà, uống (đưa lên ngang miệng, 1.6 s), đặt lại đúng chỗ cũ. Gaze: nhìn bài mình và pot; chỉ quay sang người đang tới lượt khi người đó **bet/raise**; quay đầu chậm (`gazeTurnSec 0.6`), không bao giờ nhìn Hero khi Hero đang quyết định.

**Phản ứng (tối thiểu, `expressiveness 0.35`):**

| Sự kiện | Thời lượng | Key pose |
|---|---:|---|
| check | 300 | gõ 1 ngón tay phải lên rail (tay thả khỏi thế khoanh, nhấc 0.02, hạ) |
| call | 650 | tay phải trượt từ stack ra betPos, lòng tay úp (`palm: 'push'`), về khoanh tay |
| bet/raise | 700 | như call, thêm `focused`, lean +0.04 |
| fold | 500 | đẩy bài về muck bằng mép bàn tay, chậm và gọn (`palm: 'push'`, không hất) |
| all-in | 800 | **hai tay** đẩy chồng chip thẳng ra, mặt không đổi |
| win | 900 | gật nhẹ 1 lần (pitch +0.08), kéo pot bằng 1 tay, mouth `flat` (không cười) |
| lose | 700 | thở ra (chest scale -0.01), khoanh tay lại, `annoyed` weight 0.4 |
| declare | 450 | giơ 1 ngón trỏ ngang vai, hạ (hiếm, `outOfTurnFreq 0.01`) |

**Reduced motion:** giữ khoanh tay, đầu nhìn tâm felt; biểu cảm đổi tức thời.

---

### 3.2 Cá — Loose-passive (Calling station)

**Tính cách:** Anh bạn vui tính, tới chơi cho vui, gì cũng theo (`continueThreshold 0.14`, `foldToRaiseFreq 0.12`, `aggressionFreq 0.06`): nhìn pot nhiều hơn nhìn đối thủ.

**Silhouette:** giữ đầu cá hôm nay (bầu tròn, vây lưng như mào, 2 vây má xoè, môi chữ O). Thân tròn bụng (`width 1.10, height 0.94, depth 1.08, waist 1.12`), vai xệ (`shoulderDrop 0.03`), ngả ra sau (`restLean -0.10`), `armRest: 'one-hand-rail'`: tay trái trên rail, tay phải hờ cạnh bát hạt.

**Palette** (2D: nền `#1f5368`, vòng `#6dc4e0`, thân `#6cc8e2`, vây `#46a3bf`):

| Phần | Hex | Ghi chú đổi so với 3D hôm nay |
|---|---|---|
| Đầu | `#62bcdc` | hôm nay `#4f9dd3`: kéo về gần 2D, giữ tối hơn 2D 8 % cho đèn ấm |
| Vây, viền mắt | `#3f93b8` | hôm nay `#3276ab` |
| Bụng/hàm | `#b4dcec` | |
| Môi, má hồng | `#d98a7c` | giữ |
| Gile (top) | `#1f5368` | hôm nay `#2f5069`: dùng đúng màu nền 2D |
| Sơ mi | `#f1e8d8` | giữ |
| Tay | `#82c8ee` | giữ |
| Props | bát `#e9dcc4` viền `#3f93b8`; hạt `#3b3330`/`#e8e0cf`; lon `#6dc4e0` đai `#f1e8d8` | |

Tương phản: đầu/felt 2.4, đầu/tường 1.8 (viền đầu ở ≥ 7 ghế), gile/tường 6.9.

**Props:**
1. **Bát hạt hướng dương** ở slot `table` bên phải: bát `r 0.06, h 0.03` (lathe 12 segment) + 8 hạt ellipsoid `0.012 × 0.006` merge. ≤ 300 tris.
2. **Lon nước ngọt** ở slot `table` bên trái: trụ `r 0.022, h 0.07`. ≤ 80 tris.

**Idle:** thở 14 lần/phút, biên độ 0.014. Chớp mắt mỗi 3–4 s. Fidget mỗi 5–8 s: nhón 1 hạt đưa lên miệng (900 ms), môi "nhai" (mouth `o` ↔ `flat` 2 lần). Gaze: nhìn **pot và board** là chính; quay sang người đang tới lượt khi có tiếng hô; `gazeTurnSec 0.4`; hay nghiêng đầu (roll ±0.08) khi nhìn.

**Phản ứng (`expressiveness 0.9`):**

| Sự kiện | Thời lượng | Key pose |
|---|---:|---|
| check | 400 | gõ 2 lần bằng 2 ngón, `happy` 0.5 |
| call | 700 | gật mạnh "ok!" (pitch +0.12) cùng lúc tay phải đẩy chip hờ hững; mouth `smile` |
| bet/raise | 800 | hiếm; hơi ngập ngừng: tay dừng 120 ms giữa đường rồi mới đẩy |
| fold | 600 | thả bài, ngả ra sau, `annoyed` 0.5, rồi quay lại nhìn pot |
| all-in | 1000 | hai tay ôm chồng chip đẩy ra, `scared` 0.6 rồi `happy` |
| win | 1100 | vây má rung (rotation ±0.15, 3 chu kỳ), `happy` + mouth `grin`, ôm pot |
| lose | 900 | xị xuống (lean -0.06, head pitch +0.1), `scared`→`annoyed` |
| declare | 500 | giơ tay phải ngang mặt, mouth `o` |

**Reduced motion:** giữ ngả ra sau và bát hạt; vây không rung.

---

### 3.3 Cáo — Tight-aggressive (TAG)

**Tính cách:** Tay chơi kỷ luật, chọn ván kỹ và khi vào là đánh mạnh (`continueThreshold 0.38`, `aggressionFreq 0.62`, `bluffFreq 0.12`): luôn quan sát, ít thừa động tác.

**Silhouette:** giữ đầu cáo hôm nay (tai tam giác dựng có chóp sẫm, má xù kem, mõm nhọn). Thân mảnh, cao (`width 0.92, height 1.04, depth 0.90, waist 0.92`), thẳng lưng, hơi chồm (`restLean +0.06`), `armRest: 'rail'`. Đỉnh tai ở 1.02.

**Palette** (2D: nền `#7a4520`, vòng `#f0a65d`, mặt `#eb944d`/`#e5883e`, kem `#faf5e8`, nét `#1f140d`):

| Phần | Hex | Ghi chú |
|---|---|---|
| Lông | `#e5883e`, đậm `#c26e2f` | giữ |
| Kem (má, mõm dưới) | `#faf5e8` | 2D |
| Chóp tai, mũi | `#3a2a23` | giữ |
| Áo vest (top) | `#6b3c1c` | **đổi** từ olive `#495e4c`: olive gần màu felt; nâu theo nền 2D |
| Sơ mi | `#f7ecdb` | giữ |
| Cà vạt (accent) | `#8f3d32` | giữ |
| Props | card protector đồng thau `#c79e59`; đồng hồ thép `#c9ccd1`, mặt `#faf5e8` | |

Tương phản: lông/felt 2.0, lông/áo 3.5, áo/tường 7.6.

**Props:**
1. **Card protector**: đĩa đồng thau `r 0.03, h 0.006` đặt lên lá bài khi được chia (slot `handR` mang ra, rồi đặt ở `cardPos` như object của figure, không phải chip). Không được giống chip mệnh giá nào (không sọc mép). ≤ 60 tris.
2. **Đồng hồ** ở `wristL`: torus `r 0.04, tube 0.008` + mặt trụ `r 0.022`. ≤ 140 tris.

**Idle:** thở 12 lần/phút, biên độ 0.010. Chớp mắt mỗi 4–5 s, nhanh 110 ms. Fidget mỗi 9–14 s: liếc đồng hồ (xoay cổ tay trái 0.4 rad, cúi 0.1, 700 ms). Gaze: **bám người đang tới lượt** chính xác, quay nhanh (`gazeTurnSec 0.25`); khi Hero quyết định thì nhìn Hero; khi không ai hành động thì nhìn board.

**Phản ứng (`expressiveness 0.6`):**

| Sự kiện | Thời lượng | Key pose |
|---|---:|---|
| check | 350 | gõ 1 đốt ngón tay (knuckle rap) |
| call | 650 | đẩy chip gọn, 1 tay, mắt vẫn nhìn người bet |
| bet/raise | 750 | đặt chip dứt khoát (`palm: 'push'`, dừng gắt), `focused`, mày hạ |
| fold | 550 | lật cổ tay đẩy bài về muck, nhặt card protector về |
| all-in | 1000 | hai tay đẩy, lean +0.12, `focused` (không la hét) |
| win | 900 | gật nhỏ, `smug` 0.5, kéo pot gọn |
| lose | 800 | nhắm mắt 300 ms, `annoyed` 0.4, nhìn lại người thắng |
| declare | 450 | chỉ ngón trỏ xuống bàn |

**Reduced motion:** giữ tư thế thẳng, đồng hồ, card protector nằm yên trên bài.

---

### 3.4 Sói — Loose-aggressive (LAG)

**Tính cách:** Kẻ săn mồi ồn ào, vào nhiều ván và bet kể cả board xấu (`continueThreshold 0.22`, `aggressionFreq 0.78`, `bluffFreq 0.38`, `outOfTurnFreq 0.28`): gây áp lực bằng ánh mắt.

**Silhouette:** thân chữ V (`width 1.18, height 1.0, depth 0.95, waist 0.85`), **chồm thấp tì khuỷu** (`restLean +0.18`, `armRest: 'elbows'`: cẳng tay nằm dọc rail, hai bàn tay gần nhau trước bài). Đầu sói: mõm dài hơn Cáo (`0.32` vs `0.28`), đầu rộng hơn, **tai ngả ra sau 35°** và chĩa ra ngoài 20°, **bờm cổ** (vòng 8 nón ngắn xoè quanh cổ). Đỉnh đầu chỉ 0.84 vì chồm.

**Palette** (2D: nền `#3b3c4f`, vòng `#b8b9d9`, mặt `#b4b9d1`, tai `#9ea3bd`, mắt `#f0c451`, nét `#1c1d29`):

| Phần | Hex |
|---|---|
| Lông | `#a9aec8`; tai, sống mũi `#9ea3bd`; mõm dưới `#d6d8e6` |
| Mắt | `#f0c451` (vàng, đồng tử `#1c1d29`) |
| Mũi, mày, viền mắt | `#1c1d29` |
| Áo khoác da (top) | `#2b2c3a`; cổ áo dựng |
| Áo thun trong (accent) | `#b8b9d9` |
| Props | tăm `#e8d2a6`; dây chuyền bạc `#c9ccd6` |

Tương phản: lông/felt 2.4, áo/tường 11.4, lông/áo 6.3 (tốt nhất nhóm).

**Props:**
1. **Tăm** ở slot `mouth`, khoé phải: trụ `r 0.004, l 0.07`, nghiêng xuống 0.3 rad. ≤ 24 tris.
2. **Dây chuyền bạc** ở slot `chest`: tube theo cung `r 0.10`, `tube 0.006`, 24 segment (figureSheen). ≤ 200 tris.

**Idle:** thở 13 lần/phút, biên độ 0.012. Chớp mắt mỗi 5–7 s (ít chớp = "nhìn chằm chằm"). Fidget mỗi 4–7 s: đảo tăm sang bên kia miệng (600 ms) hoặc gõ ngón tay luân phiên trên rail (800 ms). Gaze: nhìn **Hero** khi Hero quyết định; nhìn người vừa bet/raise; đầu hạ thấp, mắt nhìn lên (head pitch +0.1 làm nền); `gazeTurnSec 0.3`.

**Phản ứng (`expressiveness 0.8`):**

| Sự kiện | Thời lượng | Key pose |
|---|---:|---|
| check | 300 | đập lòng bàn tay xuống rail 1 lần, nhanh |
| call | 650 | hất chip ra bằng mu bàn tay, không nhìn chip |
| bet/raise | 850 | đẩy chip bằng cả bàn tay (`palm: 'push'`), lean +0.08, `smug` 0.6, nhìn thẳng người kế tiếp |
| fold | 550 | búng bài về muck (`palm: 'flick'`), ngả ra sau, `annoyed` 0.6 |
| all-in | 1200 | hai tay gạt cả chồng ra, tai dựng lên (tai xoay về 0° trong 300 ms rồi ngả lại), `angry` 0.5 (vẻ hung, không giận) |
| win | 1100 | ngả ra sau, `smug`, kéo pot bằng một cánh tay vòng |
| lose | 900 | tai cụp hẳn (ngả 60°), `annoyed`, búng tăm |
| declare | 600 | chỉ ngón trỏ vào pot, mouth `o` |

**Reduced motion:** giữ tư thế chồm và tai ngả; tai không xoay.

---

### 3.5 Điên — Maniac

**Tính cách:** Năng lượng quá tải, raise lên cap gần như mọi street và hay hô trước lượt (`aggressionFreq 0.95`, `bluffFreq 0.82`, `outOfTurnFreq 0.45`): **luôn nửa đứng**, không ngồi yên được.

**Silhouette:** người, thân thon (`width 0.95, height 1.02, depth 0.90, waist 0.95`), **`hipsLift 0.14`** (nhổm khỏi ghế), `restLean +0.28`, `armRest: 'one-hand-rail'`: tay trái chống thẳng lên rail, tay phải tự do. Đầu người tròn, **tóc nhọn tua tủa** (7 nón `r 0.04, h 0.12–0.18`, xoè hình quạt, giống đường zig-zag của 2D). Mắt **lệch cỡ** (trái `r 0.030`, phải `r 0.034`, như 2D). Miệng mặc định `grin` (nụ cười rộng lộ răng trắng). Cao nhất bàn: 1.20.

**Palette** (2D: nền `#7c2432`, vòng `#f07167`, da `#f6c7a8`, tia `#f07167`, miệng viền `#6b1d28`):

| Phần | Hex |
|---|---|
| Da | `#f6c7a8` |
| Tóc | `#f07167`, chóp tóc `#ffd166` |
| Mắt | lòng trắng `#ffffff`, đồng tử `#1d1115` |
| Miệng | răng `#ffffff`, viền `#6b1d28` |
| Áo bomber (top) | `#7c2432`, sọc tay áo `#f07167` (vertex color 2 vòng) |
| Áo thun trong | `#fff1e6` |
| Props | lon tăng lực `#f07167` đai `#ffd166`; băng cổ tay `#ffd166` |

Tương phản: tóc/felt 1.8 nhưng tóc nằm trên nền tường (tóc/tường 2.4) và có chóp vàng; áo/tường 8.0.

**Props:**
1. **Lon nước tăng lực** ở slot `table`: trụ `r 0.024, h 0.085`, đai giữa màu vàng. ≤ 80 tris.
2. **Băng cổ tay** ở `wristL`: trụ hở `r 0.042, h 0.03`. ≤ 64 tris.
3. (fx, chỉ khi all-in/raise lên cap) **tia điện**: 3 đoạn zig-zag phẳng `0.10` quanh tóc, `figureFx` vàng `#ffd166`, sống 300 ms.

**Idle:** thở **22** lần/phút, biên độ 0.018. Chớp mắt mỗi 1.5–2.5 s, hay chớp đôi. Fidget **liên tục** mỗi 2–4 s, xoay vòng: nhún gối (hips Y ±0.02, 400 ms), trống ngón tay phải trên rail (600 ms), xoay lon nước. Gaze: **đảo khắp nơi**, mỗi lần dừng 0.3–0.8 s (người đang tới lượt → pot → Hero → người khác); `gazeTurnSec 0.15`.

**Phản ứng (lớn nhất bàn, `expressiveness 1.0`):**

| Sự kiện | Thời lượng | Key pose |
|---|---:|---|
| check | 450 | hiếm; trống 2 tay lên rail, lắc đầu, `annoyed` |
| call | 700 | quăng chip ra (`palm: 'flick'`), `grin` |
| bet/raise | 1000 | nhổm thêm (hips +0.04), đập chip ra bằng cả bàn tay, `grin`, head pitch -0.1 |
| fold | 700 | **hất** bài về muck (`flick` mạnh), ngả phịch ra sau (lean -0.15) rồi bật lại tư thế |
| all-in | **1400** | hai tay gạt cả chồng, nhổm cao nhất (hips +0.06), tia điện 300 ms, `grin` |
| win | 1300 | hai tay nắm đấm lên ngang vai (không cao hơn đỉnh tóc), `grin`, nhún 2 lần |
| lose | 1100 | ôm đầu (hai bàn tay lên thái dương), `scared`→`angry`, rồi về tư thế |
| declare | 700 | chỉ thẳng vào pot, nhổm thêm 0.03, mouth `o`; hay xảy ra (0.45) nên phải gọn |

**Reduced motion:** **vẫn nửa đứng** (silhouette); không nhún, không tia điện; expression `grin` mặc định giữ.

---

### 3.6 Đại gia — Whale

**Tính cách:** Ông chủ chịu chi, stack to, call lớn kể cả bằng draw yếu (`continueThreshold 0.20`, `foldToRaiseFreq 0.18`, `drawContinueBoost` cao): ngồi như trên ngai, không vội.

**Silhouette:** to tròn nhất (`width 1.30, height 1.0, depth 1.30, waist 1.25`), ngả ra sau (`restLean -0.06`), `armRest: 'rail'` nhưng tay phải cầm xì gà khi idle. Đầu người tròn to, **mũ fedora vành rộng** (vành `r 0.31` → rộng 0.62, chóp `r 0.17, h 0.14`), **kính đen** hai mắt chữ nhật. Ria mép ngắn. Đỉnh mũ ở 1.00, nhưng đọc được nhờ vành rộng nhất bàn.

Về **vương miện** trong 2D: 3D dùng fedora để thực tế hơn; đai mũ vàng `#f3cf7a` cắt 3 răng thấp (`h 0.025`) ở mặt trước, gợi lại vương miện. Đã chốt, xem §6.

**Palette** (2D: nền `#65501e`, vòng `#f3cf7a`, da `#f0cba4`, vương miện `#f3cf7a` viền `#7d5c16`, kính `#1b2421`):

| Phần | Hex |
|---|---|
| Da | `#f0cba4` |
| Kính đen | `#1b2421` (figureSheen), gọng `#c79e59` |
| Mũ | `#efe3c8`, đai `#f3cf7a`, mép đai `#7d5c16` |
| Ria, mày | `#2c241d` |
| Áo vest (top) | `#65501e` |
| Sơ mi hở cổ | `#fdf6e3` |
| Dây chuyền, nhẫn | `#f3cf7a` (figureSheen); 1 nhẫn đá đỏ `#c73b3a` |
| Xì gà | thân `#6b4226`, đai `#f3cf7a`, tàn `#ff7a3d` (figureFx) |

Tương phản: mũ/tường **1.0** → viền đầu bắt buộc ở mọi số ghế; mũ/felt 4.1; vest/tường 6.4; mặt/vest 6.1.

**Props:**
1. **Xì gà** ở slot `handR` khi idle, chuyển sang `mouth` khi win: trụ `r 0.012, l 0.11`, đai vàng, đầu tàn fx `r 0.013`. ≤ 90 tris. Không có khói liên tục (khói che board); chỉ 1 cụm khói nhỏ 600 ms khi win, bay **lên và ra sau** nhân vật.
2. **Nhẫn** ×3 ở ngón tay 2 bàn tay (merge vào `foreArm`): torus `r 0.014, tube 0.005`. ≤ 3 × 48 tris.
3. **Chồng chip cao**: **là stack thật của Đại gia**, không phải chip trang trí. P4c yêu cầu tabletop xếp stack của ghế này thành **1–2 cột cao** thay vì nhiều cột thấp (tham số `stackStyle: 'tower'` của seat). **Cấm** thêm chip giả: stack là thông tin.

**Idle:** thở 11 lần/phút, biên độ 0.016 (bụng). Không chớp mắt (kính đen che); thay bằng nhấc kính 1 lần mỗi 20–30 s (đẩy kính xuống sống mũi 0.02, nhìn qua gọng, 1.2 s). Fidget mỗi 6–10 s: rít xì gà (đưa lên miệng 1.0 s, tàn sáng lên), xoay nhẫn. Gaze: nhìn **quanh phòng và stack của mình**, quay chậm (`gazeTurnSec 0.7`), nhìn người bet lớn.

**Phản ứng (`expressiveness 0.7`):**

| Sự kiện | Thời lượng | Key pose |
|---|---:|---|
| check | 400 | phẩy tay có nhẫn (cổ tay xoay 0.4 rad), không nhìn bàn |
| call | 800 | đẩy chip bằng mu bàn tay, chậm rãi, `smug` 0.4 |
| bet/raise | 850 | đặt chip, ngả ra sau, chỉnh mũ |
| fold | 600 | đẩy bài đi bằng 2 ngón, nhún vai (chest Y +0.02) |
| all-in | 1100 | hai tay đẩy tháp chip, `smug`, ngả hẳn ra sau |
| win | 1200 | xì gà lên miệng, cụm khói nhỏ, kéo pot bằng hai tay vòng |
| lose | 900 | nhún vai, `annoyed` 0.3, búng tàn xì gà |
| declare | 550 | giơ xì gà như chỉ, mouth `o` |

**Reduced motion:** giữ xì gà trên tay (tàn sáng tĩnh), kính, ngả sau; không khói.

---

### 3.7 Thỏ — Weak-tight

**Tính cách:** Cậu em nhút nhát, bỏ bài ngay khi bị raise kể cả bài khá (`foldToRaiseFreq 0.92`, `bluffFreq 0.01`): co người, tránh ánh mắt.

**Silhouette:** **nhỏ nhất** (`width 0.84, height 0.90, depth 0.85, waist 1.0`), `shoulderDrop -0.03` (vai nhún lên), ngồi lùi (`restLean -0.04`, `root` lùi thêm 0.05 khỏi bàn), `armRest: 'mug'`: hai tay ôm cốc trước ngực trên rail. Áo **hoodie** có mũ trùm hạ xuống, gom thành vòng dày quanh cổ, tay áo dài che nửa bàn tay. Đầu tròn nhỏ (`r 0.20`), **tai dài mảnh song song** (bầu dục `0.06 × 0.34`, lòng tai hồng), đỉnh tai 1.12. Khi sợ, tai **ngả ra sau** về 0.95.

**Palette** (2D: nền `#4e5c4c`, vòng `#c6d8b9`, mặt `#f3f5ef`, tai `#e8ece2`, lòng tai `#e6b0b0`, mắt `#29302a`):

| Phần | Hex | Ghi chú |
|---|---|---|
| Lông | `#f3f5ef`, tai ngoài `#e8ece2` | |
| Lòng tai, mũi | `#e6b0b0` | |
| Mắt | `#29302a` | |
| Hoodie (top) | `#b7cba9` | sage nhạt: sage đậm sẽ chìm vào felt xanh |
| Viền mũ, bo tay áo, túi (accent) | `#4e5c4c` | màu nền 2D, tạo đường viền |
| Dây rút mũ | `#f3f5ef` | |
| Props | cốc `#c6d8b9`, sữa `#f3f5ef` | |

Tương phản: lông/tường **1.1** → viền đầu bắt buộc; hoodie/felt 3.0, hoodie/rail 5.9; hoodie sage đậm `#7d8f78` chỉ đạt 1.5 với felt nên **không dùng**.

**Props:**
1. **Hoodie** là một phần thân (mũ gom = torus dày `r 0.15, tube 0.05` quanh cổ, dây rút 2 trụ `0.004 × 0.08`). ≤ 400 tris.
2. **Cốc sữa ấm** ở slot `handL`/`handR` (hai tay ôm): trụ `r 0.035, h 0.07`, quai torus nhỏ. Không có hơi nước (hơi nước là của Nóng). ≤ 150 tris.

**Idle:** thở **18** lần/phút, nông (biên độ 0.010). Chớp mắt mỗi 2–3 s (lo lắng). Fidget mỗi 5–8 s: kéo dây rút hoodie (300 ms), nhấp sữa (900 ms), tai giật nhẹ (một tai xoay 0.1 rad, 200 ms). Gaze: **tránh ánh mắt**: nhìn xuống bài mình là chính; khi có bet/raise thì liếc nhanh người đó 400 ms rồi nhìn xuống; không bao giờ nhìn Hero lâu hơn 500 ms. `gazeTurnSec 0.2` khi liếc, `0.5` khi quay về.

**Phản ứng (`expressiveness 0.9`, biên độ thân nhỏ):**

| Sự kiện | Thời lượng | Key pose |
|---|---:|---|
| check | 350 | đặt cốc xuống, gõ 1 lần rất nhẹ, nhìn xuống |
| call | 750 | đẩy chip chậm bằng đầu ngón, dừng giữa chừng 100 ms, `scared` 0.3 |
| bet/raise | 800 | hiếm; đẩy chip rồi rụt tay nhanh, tai dựng thẳng |
| fold | 500 | **trượt** bài về muck nhẹ nhàng (`palm: 'push'`, chậm), tai cụp, `scared` 0.5; hay xảy ra |
| all-in | 1000 | hai tay đẩy, nhắm mắt (lids 1.0 trong 400 ms), tai ngả hẳn |
| win | 1000 | tai dựng thẳng, `happy` + mouth `smile` nhỏ, kéo pot về sát ngực |
| lose | 900 | co người (shoulder -0.02, lean -0.06), tai cụp, `scared` |
| declare | 450 | rất hiếm (0.01); giơ tay nửa chừng rồi hạ |

**Reduced motion:** giữ tư thế co, ôm cốc; tai đứng yên ở vị trí của expression.

---

### 3.8 Bẫy — Slowplay / check-raise

**Tính cách:** Tay gài bẫy kín đáo, check bài mạnh rồi check-raise (`slowplayFreq 0.85`, `checkRaiseFreq 0.92`): bình thản, nửa cười, khó đọc.

**Silhouette:** người, thân thon (`width 0.94, height 1.0, depth 0.92, waist 0.95`), **ngả ra sau** (`restLean -0.14`), `armRest: 'steeple'`: hai khuỷu trên rail, đầu ngón tay chụm thành tháp trước ngực ở `y 0.30, z 0.30`. Đầu người, **mũ nồi** (newsboy, sát đầu, `r 0.20`, phồng nhẹ) có **lưỡi trai** chìa về trước `0.12`, kéo thấp. **Kính dải tối**: một dải kính liền màu tím than ngang mắt (gợi mặt nạ của 2D), hai chấm mắt vàng ánh qua kính. Miệng mặc định `smirk`. Đỉnh mũ 0.88.

**Palette** (2D: nền `#472c54`, vòng `#cfa6e8`, da `#ecd2b8`, mặt nạ `#2c1738`, mắt `#edc28d`, miệng `#472c54`):

| Phần | Hex |
|---|---|
| Da | `#ecd2b8` |
| Kính dải | `#2c1738` (figureSheen) |
| Chấm mắt | `#edc28d` |
| Miệng, mày | `#472c54` |
| Mũ nồi | `#472c54` |
| Áo khoác (top) | `#2e2236` |
| Khăn quàng mảnh / áo cổ lọ (accent) | `#cfa6e8` |
| Props | đồng xu đồng thau `#c79e59` |

Tương phản: mặt/tường **1.2** → viền đầu bắt buộc (mũ tối giúp viền trên); mặt/áo 10.4, áo/tường 12.4.

**Props:**
1. **Mũ nồi** (slot `head`): sphere dẹt `0.20 × 0.08 × 0.21` + lưỡi trai (sphere cắt `0.12` dẹt). ≤ 300 tris.
2. **Đồng xu may mắn** (slot `handR`): trụ `r 0.016, h 0.004`, lăn qua các đốt ngón tay khi fidget. **Đồng xu, không phải chip**: không sọc mép, màu đồng thau. ≤ 40 tris.
3. **Khăn quàng mảnh** (merge vào `torso`): 2 dải dẹt buông trước ngực.

**Idle:** thở **9** lần/phút, biên độ 0.008 (chậm nhất bàn). Chớp mắt mỗi 6–8 s, chậm 200 ms; mi nghỉ khép 0.35 (mắt lim dim). Fidget mỗi 7–12 s: lăn đồng xu qua 4 ngón (1.2 s), hoặc gõ nhẹ 2 đầu ngón trỏ vào nhau. Gaze: nhìn **người đang tới lượt** với đầu nghiêng (roll 0.06), dừng lâu 2–4 s, quay rất chậm (`gazeTurnSec 0.8`).

**Phản ứng (`expressiveness 0.5`):**

| Sự kiện | Thời lượng | Key pose |
|---|---:|---|
| check | 450 | gõ 1 lần chậm bằng ngón trỏ, `smirk` (**luôn luôn**, không phụ thuộc bài) |
| call | 700 | rã tay chụm, đẩy chip gọn, về chụm tay |
| bet/raise | 900 | đẩy chip bằng 2 ngón, **chậm**, lean +0.06, nâng lưỡi trai 0.05 rad, `smug` |
| fold | 550 | lật bài úp đẩy đi gọn, không biểu cảm |
| all-in | 1000 | hai tay đẩy chậm và đều, `smug`, không nhổm |
| win | 1000 | chụm tay lại, gật 1 lần, `smug` + `smirk` rộng hơn |
| lose | 800 | nghiêng đầu, kéo lưỡi trai xuống thấp hơn (che mắt), `neutral` |
| declare | 500 | giơ 2 ngón như ra hiệu, mouth `smirk` |

**Reduced motion:** giữ chụm tay, mũ, `smirk`; đồng xu nằm yên.

---

### 3.9 Nóng — Tilter

**Tính cách:** Bình thường chơi chắc tay gần Cáo, nhưng thua pot lớn hoặc bad beat là "sôi" lên và đánh rộng, bet/raise lên cap (`profiles.ts` `nong` + tilt params): cái ấm đang lặng hay đang sôi.

**Silhouette:** giữ **đầu ấm trà** hôm nay (thân lathe, đai, nắp xoay có núm, **vòi** ở `+X` local, **quai cung** trên đỉnh có tay cầm gỗ). Thân trung bình (`width 1.02, height 1.0, depth 1.0, waist 1.0`), căng (`restLean +0.08`), `armRest: 'rail'`. Đỉnh quai ở 1.10. Quai cung + vòi lệch một bên là silhouette không ai có.

**Đổi so với hôm nay (cần cho tilt đọc được):** vỏ ấm **bình thường màu da kem** `#f0cba4` như mặt 2D bình thường; **chỉ khi tilt** mới nóng lên đỏ `#e26252` như mặt 2D tilt. Hôm nay vỏ luôn đỏ `#c95849`, nên trạng thái tilt chỉ còn khác ở mày và hơi nước. Đã chốt, xem §6.

**Palette** (2D bình thường: nền `#5a3a28`, vòng `#e8a87c`, mặt `#f0cba4`, mày `#3c2618`, mắt `#2b1b12`, miệng `#5c3926`; 2D tilt: nền `#7f1d1d`, vòng `#ff7052`, mặt `#e26252` viền `#ffb399`, nét `#2d0909`, vệt nóng `#ff9f68`):

| Phần | Bình thường | Tilt |
|---|---|---|
| Vỏ ấm (`nongShellMat`) | `#f0cba4` | `#e26252` (mép sáng `#ffb399` bằng vertex color cố định ở vành) |
| Đai vỏ | `#5a3a28` | `#5a3a28` (giữ nguyên: đai là vertex color trong mesh `head`, đổi màu sẽ tốn thêm một mesh) |
| Mày, mắt | `#3c2618` / `#2b1b12` | mày `#2d0909` (mày là mesh riêng `browL/R`, đổi vertex color một lần khi qua t = 0.5); mắt giữ `#2b1b12` |
| Miệng | `#5c3926` | `#2d0909` |
| Nắp, vòi, quai | đồng thau `#c19654`, gỗ `#4b3328` | như cũ |
| Hơi nước | ẩn | `#fbf6ec`, viền ấm `#ff9f68` |
| Áo cardigan (top) | `#5a3a28` | như cũ |
| Áo trong (accent) | `#c79045` | như cũ |
| Khăn tay | `#e8a87c` | như cũ |

Tương phản: vỏ bình thường/felt 3.4 nhưng vỏ/tường **1.3** → viền đầu bắt buộc; vỏ tilt/tường 2.8, vỏ tilt/felt 1.5 (đầu không nằm trên felt nên chấp nhận).

**Props:**
1. **Khăn tay** gấp ở túi áo (slot `chest`): hộp dẹt `0.06 × 0.03 × 0.008` thò ra. Khi tilt ở mức 1, mỗi 8–12 s rút khăn chấm lên vỏ ấm (1.2 s) rồi cất. ≤ 40 tris.
2. Hơi nước là fx của đầu (4 cụm sphere như hôm nay, `figureFx`).

**Idle bình thường:** thở 14 lần/phút, biên độ 0.012. Chớp mắt mỗi 4 s. Fidget mỗi 6–9 s: gõ ngón tay 3 nhịp. Gaze: bám người đang tới lượt như Cáo nhưng chậm hơn (`gazeTurnSec 0.35`). Nắp ấm nghỉ (`lidTilt 0.02`), không hơi nước.

**Trạng thái tilt** (spec §4.1.1; thông tin công khai):

| Tham số | Bình thường (t = 0) | Tilt (t = 1) |
|---|---|---|
| Vỏ ấm | `#f0cba4` | `#e26252` |
| browTilt | 0 (mày ngang như 2D) | +0.45 (cau có, đầu trong cụp) |
| mouth | `flat` | `frown` |
| lids | 0.10 | 0.30 (nheo) |
| restLean | +0.08 | +0.16 |
| shoulderDrop | 0 | -0.02 (vai gồng lên) |
| Thở | 14/phút, 0.012 | 24/phút, 0.020 |
| Fidget | mỗi 6–9 s | mỗi 1.5–2.5 s: trống ngón nhanh, nắp ấm rung |
| Nắp ấm | 0.02 rad, đứng yên | rung 9 Hz biên độ 0.12 rad, từng đợt 300 ms mỗi 2–3 s |
| Hơi nước | ẩn (scale 0) | phụt từ vòi mỗi 1.5 s, scale 0 → 1.0 → tan trong 900 ms |
| Gaze | người đang tới lượt | **người thắng pot vừa rồi** (công khai) khi không ai hành động; nhìn người đang tới lượt khi có hành động |
| Ghế | — | quầng đỏ mờ `#ff7052` dưới chân ghế, opacity 0.30, ngoài felt; **khác** vòng "đang tới lượt" (vàng, trên felt) |

- **Ramp vào:** ngay khi engine bật tilt (V6: "ngay ván đó"). Phản ứng `lose` chạy trước; t tăng 0 → 1 trong **800 ms** bắt đầu ở mốc 40 % của `lose`, easing `easeOutCubic`. Phụt hơi đầu tiên ở t = 1 (to nhất: scale 1.3).
- **Ramp ra:** khi engine tắt tilt (đầu ván mới sau 3–5 ván), t giảm 1 → 0 trong **2 000 ms** (`easeInOutSine`): màu nguội dần, nắp ngừng rung ngay, hơi nước tắt sau cụm cuối, mày giãn ra cuối cùng.
- Phản ứng trong lúc tilt dùng biên độ ×1.3 và cảm xúc dịch lên một bậc: `annoyed` → `angry`; fold = **đập** bài (`flick` mạnh, nắp nảy 0.2 rad); win = `smug` thay vì `happy`.

**Phản ứng bình thường (`expressiveness 0.8`):**

| Sự kiện | Thời lượng | Key pose (bình thường / tilt) |
|---|---:|---|
| check | 350 | gõ rail / gõ mạnh + lắc đầu |
| call | 650 | đẩy chip gọn / hất chip |
| bet/raise | 800 | đặt chip dứt khoát / đập chip, nắp nảy |
| fold | 550 | đẩy bài về muck / đập bài, phụt hơi |
| all-in | 1100 | hai tay đẩy / hai tay gạt mạnh, phụt hơi lớn |
| win | 1000 | gật, `happy` 0.6 / `smug`, nắp nảy |
| lose | 900 | `annoyed`, ngả sau / `angry`, đấm nhẹ lên rail (tay không rời rail) |
| declare | 500 | chỉ tay / chỉ tay + phụt hơi |

**Reduced motion:** màu vỏ, mày, miệng đổi **tức thời** khi tilt; hơi nước hiện 2 cụm **đứng yên**; nắp không rung; quầng đỏ dưới ghế hiện tĩnh. Đây là chỗ duy nhất reduced motion vẫn giữ fx, vì tilt là thông tin (spec §4.1.1).

---

## 4. Phản ứng so với gameplay

### 4.1 Thời lượng

- **Không bao giờ block.** `playReaction` là fire-and-forget. Engine, `tableMotion` và lượt kế tiếp **không chờ** phản ứng. Phản ứng mới cắt phản ứng cũ của cùng nhân vật với crossfade 120 ms.
- **Trần thời lượng:** 1 200 ms cho mọi phản ứng; ngoại lệ Điên `all-in` 1 400 ms. Check ≤ 450 ms, declare ≤ 700 ms.
- **Đồng bộ với chip/bài:** tay bắt đầu reach ở t = 0 cùng lúc chip bay (`betChipsMs 220`), **tới betPos trước 200 ms**, rồi lùi về. Fold: tay hất ở 0–150 ms, bài bay theo `foldSeatMs 220` bắt đầu ở 120 ms. Thắng: tay vòng kéo trong khi `payoutMs 340` chạy. Tay không bao giờ đi trước chip quá 80 ms hoặc sau quá 120 ms.
- Ở tốc độ nhanh của Sandbox (hành động cách nhau < 600 ms), phản ứng của bot sau cắt phản ứng của bot trước; mỗi người chỉ được giữ phần "đuôi" (expression) tối đa 600 ms sau khi người kế hành động.

### 4.2 Không gian

- **Vùng cấm** (giống projection test của P3 và test badge Hero): lá chung, pot, số call, bài Hero, stack Hero, mọi bubble hành động, badge Hero. Ở **mọi frame** của mọi phản ứng, bounding box chiếu lên màn hình của mọi mesh nhân vật **không được** cắt các vùng này, ở 4/7/10 ghế × 320×700, 390×844, 1280×800 (thêm 1440×900 theo V4).
- **Hành lang tay:** tay chỉ vào felt theo đoạn thẳng từ tay nghỉ tới `betPos`, `stackPos`, `cardPos`, `muckPos` của **chính ghế đó**, nhấc tối đa 0.06 trên felt, trong ≤ 450 ms mỗi lần.
- **Biên ngang:** mọi điểm của nhân vật nằm trong `±0.8 × (nửa khoảng cách tới ghế bên cạnh)` theo trục ngang của ghế, để không đè nhân vật hay bubble ghế kề ở 10 ghế.
- **Biên dọc:** không gì lên cao hơn đỉnh silhouette nghỉ của chính nhân vật + 0.06 (Điên win: nắm đấm tối đa ngang đỉnh tóc). Khói, hơi nước, tia điện chỉ bay **lên trên và ra sau** nhân vật (`-Z` local), không bao giờ về phía tâm bàn.
- **Đầu và thân:** lean trong [-0.18, +0.30] rad; đầu dịch ≤ 0.08 u so với nghỉ.

### 4.3 Thứ tự ưu tiên khi đông

Ở 10 ghế, nếu `seatCount ≥ 8`: biên độ phản ứng ×0.75, bỏ fidget của người không phải đang tới lượt khi Hero quyết định (bàn yên khi Hero nghĩ), giới hạn **tối đa 3** nhân vật đang chạy phản ứng cùng lúc (cái cũ nhất bị cắt về expression tĩnh).

### 4.4 Luật cứng: không lộ thông tin ẩn

- Mọi idle, gaze, expression, phản ứng chỉ được dùng: sự kiện công khai (hành động, hô trước lượt, thắng/thua đã lộ, tilt của Nóng), vị trí ghế, và tính cách cố định.
- **Cấm** dùng bài tẩy, equity, hay quyết định nội bộ của bot (ví dụ: Bẫy chỉ `smirk` khi slowplay là **sai**: nó `smirk` mọi lần check). Không có "tell" thật trước showdown.
- Không prop nào giống chip mệnh giá (màu + sọc mép) hay lá bài. Stack chip là thông tin; props không được thêm chip.

---

## 5. Acceptance checklist cho reviewer P4b / P4c

### 5.1 Shared rig (P4b)

- [ ] `figures/rivalRig.ts` xuất `RivalFigureJoints`, `FigurePoseTarget`, `FigureExpression`, `FigureReactionKind`, `RivalFigure` khớp §1 (có thể thêm field, không bớt).
- [ ] Comment đầu file chốt quy ước trái/phải (§1.1).
- [ ] Tay nghỉ `'rail'` trùng vị trí hôm nay ±0.005 u; mọi điểm tay ≥ `y 0.125`.
- [ ] IK hai đốt: reach tới `betPos`, `stackPos`, `cardPos`, `muckPos` của mọi ghế ở 4/7/10 ghế, khuỷu không đâm vào thân, không lật ngược.
- [ ] 7 expression đổi được, blend 180 ms; mouth chỉ 1 mesh visible.
- [ ] Bốn material dùng chung + `nongShellMat`; không material nào tạo mới mỗi nhân vật (kiểm bằng `Set` uuid ≤ 5 trên toàn bộ 9 nhân vật).
- [ ] Merge theo bảng §1.6; mỗi nhân vật ≤ 12 mesh visible khi nghỉ.
- [ ] Budget §2.1 đo bằng script (triangle, mesh visible, castShadow) cho từng nhân vật ở LOD0 và LOD1; số in trong report.
- [ ] `renderer.info.render.calls` và triangle cả frame ở 10 ghế 1280×800, so với số P3.
- [ ] `CharactersRig` giữ `root`, `applyPose(CharacterPoseState)`, `setOccupiedRivals`; Drill 3 phase nhìn giống hôm nay (shot so sánh trước/sau).
- [ ] Reduced motion đúng bảng §2.4 (test đơn vị: sau `setReducedMotion(true)`, 2 s `update` không đổi transform nào ngoài expression).
- [ ] `dispose()` giải phóng geometry merge; không leak khi đổi số ghế 4 → 10 → 4 (đếm `renderer.info.memory.geometries`).
- [ ] Test chiếu hình: mọi phản ứng của mọi nhân vật lấy mẫu ở 0/25/50/75/100 % không cắt vùng cấm §4.2.
- [ ] Không có import tải ngoài, không file ảnh/model mới.

### 5.2 Mỗi nhân vật (P4b: Đá, Cá, Cáo, Sói, Điên, Nóng; P4c: Đại gia, Thỏ, Bẫy)

- [ ] Silhouette khớp hàng của nhân vật trong bảng §3 (dáng thân, cao đầu ±0.04 u, tư thế, đỉnh đầu).
- [ ] Hex của da/lông, top, accent, props khớp sheet (vertex color đúng hex, sai số ±2 mỗi kênh trước ánh sáng).
- [ ] Props đúng số lượng, kích thước ±20 %, không prop nào giống chip hay bài.
- [ ] Viền đầu bật đúng điều kiện (§1.5).
- [ ] Idle: nhịp thở, khoảng chớp, fidget và gaze habit đúng sheet (đo trong 30 s ghi log).
- [ ] 8 phản ứng có mặt, thời lượng ≤ giá trị sheet + 10 %, khác bản của người khác ở key pose ghi trong sheet.
- [ ] Đá phản ứng nhỏ nhất bàn; Điên lớn nhất bàn (so biên độ lean và tay).
- [ ] Đọc được ở seat xa nhất (mặt chính diện) và seat cạnh (góc ~75°, nhìn nghiêng).
- **Riêng:**
  - [ ] Đá: khoanh tay, đầu đỉnh phẳng, ly trà đá.
  - [ ] Cá: màu đã kéo về 2D (`#62bcdc`, gile `#1f5368`), bát hạt.
  - [ ] Cáo: áo vest nâu `#6b3c1c` (không còn olive), card protector đồng thau trên bài.
  - [ ] Sói: tai ngả sau, bờm cổ, chồm tì khuỷu, tăm.
  - [ ] Điên: hips nhổm 0.14 ở **mọi** trạng thái, kể cả reduced motion.
  - [ ] Đại gia: fedora vành 0.62, kính đen, xì gà, 3 nhẫn; stack dạng tháp là **stack thật**, không chip giả.
  - [ ] Thỏ: nhỏ nhất, hoodie sage nhạt, tai cụp khi sợ, ôm cốc.
  - [ ] Bẫy: mũ nồi lưỡi trai, kính dải tối, chụm tay, `smirk` mọi lần check.
  - [ ] Nóng: vỏ kem khi bình thường, đỏ khi tilt; ramp vào 800 ms, ra 2 000 ms; reduced motion đổi tức thời.

### 5.3 Shot list (so với sheet)

Lưu vào `F:\CODE\Poke\.handoff\shots\`, tên `p4b-*` hoặc `p4c-*`:

1. `p4x-lineup-front.png`: 9 nhân vật (hoặc phần của packet) xếp hàng ngang, camera chính diện ngang tầm, nền phòng thật, 1280×800. **So trực tiếp với sheet SVG.**
2. `p4x-lineup-side.png`: cùng hàng, xoay 75° (nhìn nghiêng).
3. `p4x-10seat-320x700.png`, `p4x-10seat-390x844.png`, `p4x-10seat-1280x800.png`: bàn 10 ghế ở lúc Hero quyết định. Đếm được 9 silhouette khác nhau ở 320 px.
4. `p4x-7seat-390x844.png`, `p4x-4seat-390x844.png`.
5. `p4x-<rival>-reactions.png`: lưới 4×2 frame ở đỉnh của 8 phản ứng, cho từng nhân vật của packet.
6. `p4b-nong-tilt.png`: Nóng bình thường và tilt cạnh nhau, cùng camera; và một shot reduced motion lúc tilt.
7. `p4x-10seat-reduced-motion.png`: bàn 10 ghế với reduced motion bật.
8. `p4b-drill-before-after.png`: Drill 3 phase trước và sau (Cá, Cáo, Nóng).

## 6. Quyết định đã chốt (2026-11-24)

Người dùng chốt cả 3 câu theo đề xuất của bible này. P4b/P4c làm theo, không hỏi lại.

1. **Nóng:** vỏ ấm màu kem `#f0cba4` khi bình thường, chuyển đỏ `#e26252` chỉ khi tilt (§3.9).
2. **Đại gia:** đội fedora vành rộng; đai mũ vàng có 3 răng thấp gợi lại vương miện 2D (§3.6).
3. **Đại gia:** ngồi sau chồng chip cao. Đó là stack thật xếp dạng tháp (`stackStyle: 'tower'`), không có chip giả (§3.6, prop 3).
