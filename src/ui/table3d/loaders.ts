/** each 3D table is its own chunk, so three.js only downloads once a table is on screen */
export const loadSceneTable = () => import('../drill3d/scene/DrillScene').then((m) => m.DrillScene);

export const loadClayTable = () =>
  import('../clayTable/ClayTableView').then((m) => m.ClayTableView);
