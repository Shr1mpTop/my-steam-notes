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
    position?: number[];
    rotation?: number[];
    scale?: number[];
    [key: string]: unknown;
  }

  export class Viewer {
    constructor(params?: ViewerParameters);
    addSplatScene(path: string, options?: SplatSceneOptions): Promise<unknown>;
    start(): void;
    stop(): void;
    dispose(): void;
  }
}
