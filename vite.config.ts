import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // the 3D table loads late: without this, the first click on Sandbox makes the dev server reload the page
  optimizeDeps: {
    include: [
      'three/examples/jsm/loaders/GLTFLoader.js',
      'three/examples/jsm/geometries/RoundedBoxGeometry.js',
    ],
  },
  build: {
    // Only the lazy-loaded three-vendor chunk (Three 0.187 core, ~583 kB raw / ~147 kB gzip)
    // exceeds 500 kB; every app/non-3D chunk remains < 235 kB and never statically imports Three.
    chunkSizeWarningLimit: 620,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/') || id.includes('\\node_modules\\three\\')) {
            return 'three-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
