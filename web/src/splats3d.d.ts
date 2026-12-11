/* ambient declarations for @mkkellogg/gaussian-splats-3d (the package ships
   no .d.ts) — only the surface the Splat Gallery portal consumes. */

declare module "@mkkellogg/gaussian-splats-3d" {
  export interface ViewerParameters {
    cameraUp?: number[];
    initialCameraPosition?: number[];
    initialCameraLookAt?: number[];
    rootElement?: HTMLElement;
    useBuiltInControls?: boolean;
    sharedModeForSplatBuffers?: boolean;
    sharedMemoryForWorkers?: boolean;
    selfDrivenMode?: boolean;
    renderer?: unknown;
    showLoadingUI?: boolean;
    sphericalHarmonicsDegree?: number;
    antialiased?: boolean;
    dynamicScene?: boolean;
  }

  export interface SplatSceneOptions {
    progressiveLoad?: boolean;
    showLoadingUI?: boolean;
    /** explicit scene format — required for blob URLs (no extension):
        0 = .splat, 1 = .ksplat, 2 = .ply, 3 = .spz */
    format?: number;
    position?: number[];
    rotation?: number[];
    scale?: number[];
    [key: string]: unknown;
  }

  export class SplatLoader {
    constructor();
    /** (file, minimumAlpha, compressionLevel, optimizeSplatData, SH degree) */
    loadFromFile(file: File, minimumAlpha?: number, compressionLevel?: number, optimizeSplatData?: boolean, outSphericalHarmonicsDegree?: number): Promise<unknown>;
  }

  export class Viewer {
    constructor(params?: ViewerParameters);
    addSplatScene(path: string, options?: SplatSceneOptions): Promise<unknown>;
    addSplatBuffers(splatBuffers: unknown[], sceneOptions?: unknown[], finalBuild?: boolean, showLoadingUI?: boolean, showLoadingProgress?: boolean, replaceExisting?: boolean, preserveDerivedData?: boolean): Promise<unknown>;
    optimizeSplatData: boolean;
    camera?: {
      position: { x: number; y: number; z: number; set(x: number, y: number, z: number): void };
      lookAt(x: number, y: number, z: number): void;
    };
    start(): void;
    stop(): void;
    dispose(): void;
  }
}
