import * as THREE from 'three';
import {
  ColormapId,
  LayerVisibility,
  Measurement3D,
  Target3D,
  VoxelGrid3D
} from '../../types/geophysics';
import { getColormapLUT } from '../colormaps';
import { extractIsosurface, IsosurfaceMesh } from '../geometry/marchingCubes';

export type CameraPreset = 'iso' | 'top' | 'front' | 'side' | 'reset';

export interface HoverProbeHit {
  x: number;
  y: number;
  depthM: number;
  screenX: number;
  screenY: number;
}

interface SceneCallbacks {
  onSelectTarget?: (targetId: string) => void;
  onMeasureUpdate?: (m: Measurement3D) => void;
  onHoverProbe?: (hit: HoverProbeHit | null) => void;
}

export class SceneEngine {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private animId: number | null = null;
  private resizeObserver: ResizeObserver;
  private callbacks: SceneCallbacks;

  // Groups
  private rootGroup = new THREE.Group();
  private meshGroup = new THREE.Group();
  private sliceGroup = new THREE.Group();
  private bboxGroup = new THREE.Group();
  private frameGroup = new THREE.Group();
  private measureGroup = new THREE.Group();
  private compassGroup = new THREE.Group();
  private markerGroup = new THREE.Group();
  private terrainOverlayUrl: string | null = null;
  private terrainTexture: THREE.Texture | null = null;

  // State
  private currentGrid: VoxelGrid3D | null = null;
  private currentColormap: ColormapId = 'turbo';
  private currentTargets: Target3D[] = [];
  private currentLayers: LayerVisibility | null = null;
  private currentIso = 0.35;
  private selectedTargetId: string | null = null;
  private measureMode = false;
  private probeTouchLock = false;
  private lastProbeTime = 0;
  private probeMarker: THREE.Mesh;
  private measurePoints: Array<THREE.Vector3> = [];
  private lastExportableMeshes: Array<{ name: string; mesh: IsosurfaceMesh }> = [];

  // Orbit Camera State
  private spherical = new THREE.Spherical(19, Math.PI * 0.33, Math.PI * 0.25);
  private targetSpherical = new THREE.Spherical(19, Math.PI * 0.33, Math.PI * 0.25);
  private lookAt = new THREE.Vector3(0, -2.5, 0);
  private targetLookAt = new THREE.Vector3(0, -2.5, 0);

  // Pointer tracking
  private isDragging = false;
  private isRightDrag = false;
  private lastPointer = { x: 0, y: 0 };
  private dragDist = 0;
  private pinchStartDist = 0;
  private activePointers = new Map<number, { x: number; y: number }>();

  // Raycasting
  private raycaster = new THREE.Raycaster();
  private pointerNDC = new THREE.Vector2();
  private sliceZMesh: THREE.Mesh | null = null;
  private sliceXMesh: THREE.Mesh | null = null;
  private sliceYMesh: THREE.Mesh | null = null;
  private soilBoxMesh: THREE.Mesh | null = null;

  constructor(container: HTMLElement, callbacks: SceneCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#060b14');
    this.scene.fog = new THREE.Fog('#060b14', 36, 95);

    const w = Math.max(300, container.clientWidth);
    const h = Math.max(260, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 200);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setClearColor(0x060b14, 1);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    // Live 3D hover/touch probe glowing crosshair marker
    const pmGeo = new THREE.SphereGeometry(0.18, 14, 14);
    const pmMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.92,
      depthTest: false
    });
    this.probeMarker = new THREE.Mesh(pmGeo, pmMat);
    this.probeMarker.visible = false;
    this.probeMarker.renderOrder = 10;
    this.scene.add(this.probeMarker);

    // Three-point + Hemisphere lighting tuned for scientific depth perception
    this.scene.add(new THREE.HemisphereLight('#b6d4ff', '#1b2842', 1.15));
    const dir1 = new THREE.DirectionalLight('#ffffff', 1.35);
    dir1.position.set(16, 26, 18);
    this.scene.add(dir1);
    const dir2 = new THREE.DirectionalLight('#38bdf8', 0.6);
    dir2.position.set(-18, -10, -14);
    this.scene.add(dir2);
    const rim = new THREE.PointLight('#f59e0b', 0.7, 45);
    rim.position.set(0, 8, -12);
    this.scene.add(rim);

    this.rootGroup.add(this.frameGroup, this.meshGroup, this.sliceGroup, this.bboxGroup, this.measureGroup, this.compassGroup, this.markerGroup);
    this.scene.add(this.rootGroup);

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.startLoop();
  }

  private bindEvents(): void {
    const el = this.renderer.domElement;
    el.style.touchAction = 'none';
    el.style.cursor = 'grab';

    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('pointerleave', this.onPointerLeave);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', this.onContextMenu);
  }

  private onContextMenu = (e: MouseEvent) => e.preventDefault();

  private onPointerLeave = () => {
    this.probeMarker.visible = false;
    this.callbacks.onHoverProbe?.(null);
  };

  private runHoverProbe(clientX: number, clientY: number): void {
    const now = performance.now();
    if (now - this.lastProbeTime < 33) return; // ~30 Hz smooth throttling
    this.lastProbeTime = now;

    if (!this.currentGrid || !this.callbacks.onHoverProbe) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);

    const pickables = [...this.meshGroup.children, ...this.sliceGroup.children, ...this.bboxGroup.children];
    const hits = this.raycaster.intersectObjects(pickables, false);
    if (hits.length === 0) {
      this.probeMarker.visible = false;
      this.callbacks.onHoverProbe(null);
      return;
    }

    const pt = hits[0].point;
    this.probeMarker.position.copy(pt);
    this.probeMarker.visible = true;

    const g = this.currentGrid;
    this.callbacks.onHoverProbe({
      x: Math.min(g.sizeX, Math.max(0, pt.x + g.sizeX * 0.5)),
      y: Math.min(g.sizeY, Math.max(0, pt.z + g.sizeY * 0.5)),
      depthM: Math.min(g.sizeZ, Math.max(0, -pt.y)),
      screenX: clientX - rect.left,
      screenY: clientY - rect.top
    });
  }

  public setProbeTouchLock(active: boolean): void {
    this.probeTouchLock = active;
    this.renderer.domElement.style.cursor = active ? 'crosshair' : this.measureMode ? 'crosshair' : 'grab';
    if (!active) {
      this.probeMarker.visible = false;
    }
  }

  public setTransparentBackground(transparent: boolean): void {
    if (transparent) {
      this.scene.background = null;
      this.scene.fog = null;
      this.renderer.setClearColor(0x000000, 0);
    } else {
      this.scene.background = new THREE.Color('#060b14');
      this.scene.fog = new THREE.Fog('#060b14', 36, 95);
      this.renderer.setClearColor(0x060b14, 1);
    }
  }

  public setGeoTerrainOverlay(imageUrl: string | null): void {
    this.terrainOverlayUrl = imageUrl;
    if (this.terrainTexture) {
      this.terrainTexture.dispose();
      this.terrainTexture = null;
    }
    if (imageUrl) {
      const loader = new THREE.TextureLoader();
      loader.load(imageUrl, (tex) => {
        this.terrainTexture = tex;
        if (this.currentGrid && this.currentLayers) {
          this.rebuildFrameAndTopography(this.currentGrid, this.currentLayers);
        }
      });
    } else if (this.currentGrid && this.currentLayers) {
      this.rebuildFrameAndTopography(this.currentGrid, this.currentLayers);
    }
  }

  public setGeoMarkers(markers: Array<{ x: number; y: number; z: number; title: string }>): void {
    this.clearGroup(this.markerGroup);
    if (!this.currentGrid) return;
    const g = this.currentGrid;
    const pinGeo = new THREE.ConeGeometry(0.24, 0.72, 8);
    pinGeo.rotateX(Math.PI);
    const pinMat = new THREE.MeshStandardMaterial({
      color: '#f43f5e',
      emissive: '#881337',
      emissiveIntensity: 0.45
    });
    for (const m of markers) {
      const mesh = new THREE.Mesh(pinGeo, pinMat);
      mesh.position.set(m.x - g.sizeX * 0.5, -m.z + 0.45, m.y - g.sizeY * 0.5);
      this.markerGroup.add(mesh);
    }
  }

  private onPointerDown = (e: PointerEvent) => {
    if (this.probeTouchLock) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.renderer.domElement.setPointerCapture(e.pointerId);
      this.runHoverProbe(e.clientX, e.clientY);
      return;
    }
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.renderer.domElement.setPointerCapture(e.pointerId);
    if (this.activePointers.size === 1) {
      this.isDragging = true;
      this.isRightDrag = e.button === 2 || e.shiftKey;
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.dragDist = 0;
      this.renderer.domElement.style.cursor = 'grabbing';
    } else if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    // Live mouse hover / touch-lock finger probe
    if (this.probeTouchLock || (!this.isDragging && e.pointerType === 'mouse')) {
      this.runHoverProbe(e.clientX, e.clientY);
      if (this.probeTouchLock) return;
    }
    if (!this.activePointers.has(e.pointerId)) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (this.pinchStartDist > 10) {
        const delta = this.pinchStartDist - dist;
        this.targetSpherical.radius = Math.min(55, Math.max(4.5, this.targetSpherical.radius + delta * 0.05));
      }
      this.pinchStartDist = dist;
      return;
    }

    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointer.x;
    const dy = e.clientY - this.lastPointer.y;
    this.lastPointer = { x: e.clientX, y: e.clientY };
    this.dragDist += Math.hypot(dx, dy);

    if (this.isRightDrag) {
      const panSpeed = this.targetSpherical.radius * 0.0016;
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1);
      this.targetLookAt.addScaledVector(right, -dx * panSpeed);
      this.targetLookAt.addScaledVector(up, dy * panSpeed);
    } else {
      this.targetSpherical.theta -= dx * 0.0075;
      this.targetSpherical.phi = Math.min(Math.PI * 0.94, Math.max(0.08, this.targetSpherical.phi - dy * 0.0075));
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    this.activePointers.delete(e.pointerId);
    if (this.probeTouchLock) return;
    if (this.activePointers.size === 0) {
      this.isDragging = false;
      this.renderer.domElement.style.cursor = this.measureMode ? 'crosshair' : 'grab';
      if (this.dragDist < 6) {
        this.handleClick(e.clientX, e.clientY);
      }
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.targetSpherical.radius = Math.min(58, Math.max(4.2, this.targetSpherical.radius + e.deltaY * 0.015));
  };

  private handleClick(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);

    if (this.measureMode) {
      const pickables = [...this.sliceGroup.children, ...this.meshGroup.children];
      const hits = this.raycaster.intersectObjects(pickables, false);
      if (hits.length > 0 && this.currentGrid) {
        const pt = hits[0].point.clone();
        if (this.measurePoints.length >= 2) this.measurePoints = [];
        this.measurePoints.push(pt);
        this.rebuildMeasureLine();
      }
      return;
    }

    const bboxHits = this.raycaster.intersectObjects(this.bboxGroup.children, false);
    if (bboxHits.length > 0) {
      const id = bboxHits[0].object.userData?.targetId as string | undefined;
      if (id) this.callbacks.onSelectTarget?.(id);
    }
  }

  private rebuildMeasureLine(): void {
    this.clearGroup(this.measureGroup);
    const ptGeo = new THREE.SphereGeometry(0.18, 12, 12);
    const ptMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });

    for (const p of this.measurePoints) {
      const s = new THREE.Mesh(ptGeo, ptMat);
      s.position.copy(p);
      this.measureGroup.add(s);
    }

    if (this.measurePoints.length === 2 && this.currentGrid) {
      const [a, b] = this.measurePoints;
      const lineGeo = new THREE.BufferGeometry().setFromPoints([a, b]);
      const lineMat = new THREE.LineBasicMaterial({ color: '#fbbf24', linewidth: 2 });
      this.measureGroup.add(new THREE.Line(lineGeo, lineMat));

      const dx = Math.abs(b.x - a.x);
      const dy = Math.abs(b.z - a.z);
      const dz = Math.abs(b.y - a.y);
      const g = this.currentGrid;
      this.callbacks.onMeasureUpdate?.({
        p1: { x: Number((a.x + g.sizeX / 2).toFixed(2)), y: Number((a.z + g.sizeY / 2).toFixed(2)), z: Number((-a.y).toFixed(2)) },
        p2: { x: Number((b.x + g.sizeX / 2).toFixed(2)), y: Number((b.z + g.sizeY / 2).toFixed(2)), z: Number((-b.y).toFixed(2)) },
        distanceM: Number(a.distanceTo(b).toFixed(2)),
        dx: Number(dx.toFixed(2)),
        dy: Number(dy.toFixed(2)),
        dz: Number(dz.toFixed(2))
      });
    } else if (this.measurePoints.length === 1 && this.currentGrid) {
      const a = this.measurePoints[0];
      const g = this.currentGrid;
      this.callbacks.onMeasureUpdate?.({
        p1: { x: Number((a.x + g.sizeX / 2).toFixed(2)), y: Number((a.z + g.sizeY / 2).toFixed(2)), z: Number((-a.y).toFixed(2)) },
        p2: null,
        distanceM: 0, dx: 0, dy: 0, dz: 0
      });
    } else {
      this.callbacks.onMeasureUpdate?.({ p1: null, p2: null, distanceM: 0, dx: 0, dy: 0, dz: 0 });
    }
  }

  public setMeasureMode(active: boolean): void {
    this.measureMode = active;
    this.renderer.domElement.style.cursor = active ? 'crosshair' : 'grab';
    if (!active) {
      this.measurePoints = [];
      this.clearGroup(this.measureGroup);
      this.callbacks.onMeasureUpdate?.({ p1: null, p2: null, distanceM: 0, dx: 0, dy: 0, dz: 0 });
    }
  }

  public clearMeasurement(): void {
    this.measurePoints = [];
    this.clearGroup(this.measureGroup);
    this.callbacks.onMeasureUpdate?.({ p1: null, p2: null, distanceM: 0, dx: 0, dy: 0, dz: 0 });
  }

  public getExportableMeshes(): Array<{ name: string; mesh: IsosurfaceMesh }> {
    return this.lastExportableMeshes;
  }

  public captureSnapshotPNG(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  public setCameraPreset(preset: CameraPreset): void {
    const g = this.currentGrid;
    const maxDim = g ? Math.max(g.sizeX, g.sizeY, g.sizeZ * 1.4) : 12;
    const cy = g ? -g.sizeZ * 0.48 : -2.5;
    this.targetLookAt.set(0, cy, 0);

    switch (preset) {
      case 'iso':
      case 'reset':
        this.targetSpherical.set(maxDim * 1.55, Math.PI * 0.34, Math.PI * 0.24);
        break;
      case 'top':
        this.targetSpherical.set(maxDim * 1.75, 0.09, 0.001);
        break;
      case 'front':
        this.targetSpherical.set(maxDim * 1.55, Math.PI * 0.49, 0);
        break;
      case 'side':
        this.targetSpherical.set(maxDim * 1.55, Math.PI * 0.49, Math.PI * 0.5);
        break;
    }
  }

  public focusOnTarget(target: Target3D): void {
    const g = this.currentGrid;
    if (!g) return;
    this.targetLookAt.set(
      target.centroid.x - g.sizeX * 0.5,
      -target.centroid.z,
      target.centroid.y - g.sizeY * 0.5
    );
    const span = Math.max(target.dimensions.length, target.dimensions.width, target.dimensions.height, 2.5);
    this.targetSpherical.radius = Math.min(28, Math.max(6.5, span * 2.8));
  }

  public updateData(
    grid: VoxelGrid3D,
    targets: Target3D[],
    isoThreshold: number,
    layers: LayerVisibility,
    colormap: ColormapId,
    selectedTargetId: string | null,
    sliceZDepth: number,
    sliceXPos: number,
    sliceYPos: number
  ): void {
    const sizeChanged =
      !this.currentGrid ||
      this.currentGrid.sizeX !== grid.sizeX ||
      this.currentGrid.sizeY !== grid.sizeY ||
      this.currentGrid.sizeZ !== grid.sizeZ;

    this.currentGrid = grid;
    this.currentTargets = targets;
    this.currentIso = isoThreshold;
    this.currentLayers = layers;
    this.currentColormap = colormap;
    this.selectedTargetId = selectedTargetId;

    this.rebuildFrameAndTopography(grid, layers);
    this.rebuildIsosurfaces(grid, isoThreshold, layers);
    this.rebuildTargetBoxes(grid, targets, layers, selectedTargetId);
    this.updateSlices(grid, layers, colormap, sliceZDepth, sliceXPos, sliceYPos);

    if (sizeChanged) {
      this.setCameraPreset('iso');
    }
  }

  public updateSlicesOnly(
    sliceZDepth: number,
    sliceXPos: number,
    sliceYPos: number,
    layers: LayerVisibility,
    colormap: ColormapId
  ): void {
    if (!this.currentGrid) return;
    this.currentLayers = layers;
    this.currentColormap = colormap;
    this.updateSlices(this.currentGrid, layers, colormap, sliceZDepth, sliceXPos, sliceYPos);
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.LineSegments) {
        child.geometry?.dispose();
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (m && 'map' in m && m.map instanceof THREE.Texture) m.map.dispose();
          m?.dispose();
        }
      }
    }
  }

  private rebuildFrameAndTopography(grid: VoxelGrid3D, layers: LayerVisibility): void {
    this.clearGroup(this.frameGroup);
    this.clearGroup(this.compassGroup);

    const { sizeX, sizeY, sizeZ } = grid;

    // Ground grid & wireframe bounding volume
    const boxGeo = new THREE.BoxGeometry(sizeX, sizeZ, sizeY);
    const edges = new THREE.EdgesGeometry(boxGeo);
    const edgeMat = new THREE.LineBasicMaterial({ color: '#1e3a5f', transparent: true, opacity: 0.9 });
    const boxLines = new THREE.LineSegments(edges, edgeMat);
    boxLines.position.set(0, -sizeZ * 0.5, 0);
    this.frameGroup.add(boxLines);
    boxGeo.dispose();

    // Translucent soil cube cutaway toggle
    if (!layers.soilCutaway) {
      const soilGeo = new THREE.BoxGeometry(sizeX, sizeZ, sizeY);
      const soilMat = new THREE.MeshPhysicalMaterial({
        color: '#2c1f14',
        transparent: true,
        opacity: 0.14,
        roughness: 1,
        depthWrite: false
      });
      this.soilBoxMesh = new THREE.Mesh(soilGeo, soilMat);
      this.soilBoxMesh.position.set(0, -sizeZ * 0.5, 0);
      this.frameGroup.add(this.soilBoxMesh);
    }

    // Surface coordinate grid
    const gridHelper = new THREE.GridHelper(Math.max(sizeX, sizeY), 10, '#0ea5e9', '#162742');
    gridHelper.scale.set(sizeX / Math.max(sizeX, sizeY), 1, sizeY / Math.max(sizeX, sizeY));
    gridHelper.position.y = 0.01;
    this.frameGroup.add(gridHelper);

    // Optional surface topography relief mesh
    if (layers.topography) {
      const topoGeo = new THREE.PlaneGeometry(sizeX, sizeY, grid.nx - 1, grid.ny - 1);
      topoGeo.rotateX(-Math.PI / 2);
      const posAttr = topoGeo.attributes.position as THREE.BufferAttribute;
      for (let y = 0; y < grid.ny; y++) {
        for (let x = 0; x < grid.nx; x++) {
          const i = y * grid.nx + x;
          posAttr.setY(i, grid.topography2D[i]);
        }
      }
      topoGeo.computeVertexNormals();
      const topoMat = this.terrainTexture
        ? new THREE.MeshStandardMaterial({
            map: this.terrainTexture,
            transparent: true,
            opacity: 0.72,
            side: THREE.DoubleSide
          })
        : new THREE.MeshStandardMaterial({
            color: '#0e7490',
            wireframe: true,
            transparent: true,
            opacity: 0.28
          });
      this.frameGroup.add(new THREE.Mesh(topoGeo, topoMat));
    }

    // North Compass Arrow (pointing -Z)
    if (layers.compass) {
      const arrow = new THREE.ArrowHelper(
        new THREE.Vector3(0, 0, -1),
        new THREE.Vector3(-sizeX * 0.45, 0.25, sizeY * 0.42),
        Math.max(1.2, sizeX * 0.14),
        0x22d3ee,
        0.45,
        0.28
      );
      this.compassGroup.add(arrow);
    }
  }

  private addIsosurfaceMesh(
    name: string,
    field: Float32Array,
    grid: VoxelGrid3D,
    isoLevel: number,
    material: THREE.Material,
    wireframeOverlay: boolean,
    wireColor: string
  ): void {
    const iso = extractIsosurface(field, grid.nx, grid.ny, grid.nz, grid.sizeX, grid.sizeY, grid.sizeZ, isoLevel);
    if (iso.triangleCount === 0) return;

    this.lastExportableMeshes.push({ name, mesh: iso });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(iso.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(iso.normals, 3));

    const mesh = new THREE.Mesh(geo, material);
    mesh.renderOrder = name === 'NonFerrous_Metal' ? 4 : 2;
    this.meshGroup.add(mesh);

    if (wireframeOverlay) {
      const wMat = new THREE.MeshBasicMaterial({
        color: wireColor,
        wireframe: true,
        transparent: true,
        opacity: 0.18
      });
      const wMesh = new THREE.Mesh(geo.clone(), wMat);
      this.meshGroup.add(wMesh);
    }
  }

  private rebuildIsosurfaces(grid: VoxelGrid3D, iso: number, layers: LayerVisibility): void {
    this.clearGroup(this.meshGroup);
    this.lastExportableMeshes = [];

    // 1. Voids / Chambers / Caves / Tombs / Pipes
    if (layers.voids) {
      const voidMat = new THREE.MeshPhysicalMaterial({
        color: '#22d3ee',
        emissive: '#083344',
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.56,
        roughness: 0.25,
        metalness: 0.1,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      this.addIsosurfaceMesh('Voids_Chambers', grid.voidField, grid, iso, voidMat, layers.wireframeOverlay, '#67e8f9');
    }

    // 2. Split Metal field cleanly into Non-Ferrous (Gold/Silver/Copper) & Ferrous (Iron)
    if (layers.nonFerrous || layers.ferrous) {
      const nf = new Float32Array(grid.metalField.length);
      const fe = new Float32Array(grid.metalField.length);
      for (let i = 0; i < grid.metalField.length; i++) {
        if (grid.ferrousField[i] >= 0.52) fe[i] = grid.metalField[i];
        else nf[i] = grid.metalField[i];
      }

      if (layers.nonFerrous) {
        const goldMat = new THREE.MeshStandardMaterial({
          color: '#fbbf24',
          emissive: '#78350f',
          emissiveIntensity: 0.42,
          roughness: 0.24,
          metalness: 0.85,
          side: THREE.DoubleSide
        });
        this.addIsosurfaceMesh('NonFerrous_Metal', nf, grid, Math.max(0.22, iso * 0.92), goldMat, layers.wireframeOverlay, '#fef08a');
      }

      if (layers.ferrous) {
        const ironMat = new THREE.MeshStandardMaterial({
          color: '#ef4444',
          emissive: '#450a0a',
          emissiveIntensity: 0.35,
          roughness: 0.55,
          metalness: 0.55,
          transparent: true,
          opacity: 0.82,
          side: THREE.DoubleSide
        });
        this.addIsosurfaceMesh('Ferrous_Iron', fe, grid, Math.max(0.22, iso * 0.92), ironMat, false, '#fca5a5');
      }
    }

    // 3. Groundwater / Aquifer
    if (layers.water) {
      const waterMat = new THREE.MeshPhysicalMaterial({
        color: '#2563eb',
        emissive: '#1e3a8a',
        emissiveIntensity: 0.38,
        transparent: true,
        opacity: 0.58,
        roughness: 0.12,
        metalness: 0.08,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      this.addIsosurfaceMesh('Groundwater_Aquifer', grid.waterField, grid, Math.max(0.28, iso * 0.9), waterMat, layers.wireframeOverlay, '#93c5fd');
    }

    // 4. Mineralized Quartz / Sulfide IP Veins
    if (layers.mineralVeins) {
      const veinMat = new THREE.MeshStandardMaterial({
        color: '#c084fc',
        emissive: '#581c87',
        emissiveIntensity: 0.42,
        transparent: true,
        opacity: 0.68,
        roughness: 0.35,
        metalness: 0.3,
        side: THREE.DoubleSide
      });
      this.addIsosurfaceMesh('Mineral_IP_Vein', grid.ipField, grid, Math.max(0.28, iso * 0.9), veinMat, layers.wireframeOverlay, '#e9d5ff');
    }
  }

  private rebuildTargetBoxes(
    grid: VoxelGrid3D,
    targets: Target3D[],
    layers: LayerVisibility,
    selectedId: string | null
  ): void {
    this.clearGroup(this.bboxGroup);
    if (!layers.boundingBoxes) return;

    for (const t of targets) {
      const w = Math.max(0.3, t.bbox.maxX - t.bbox.minX);
      const d = Math.max(0.3, t.bbox.maxY - t.bbox.minY);
      const h = Math.max(0.25, t.bbox.maxZ - t.bbox.minZ);
      const isSelected = t.id === selectedId;

      const geo = new THREE.BoxGeometry(w, h, d);
      const edges = new THREE.EdgesGeometry(geo);
      const color = isSelected
        ? '#fef08a'
        : t.fusionConfirmed
        ? '#fbbf24'
        : t.category === 'water'
        ? '#3b82f6'
        : t.category === 'mineral_vein'
        ? '#c084fc'
        : t.category === 'pipe'
        ? '#10b981'
        : t.category === 'boulder_trash'
        ? '#ef4444'
        : '#22d3ee';

      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: isSelected ? 1 : 0.48 })
      );
      line.position.set(
        (t.bbox.minX + t.bbox.maxX) * 0.5 - grid.sizeX * 0.5,
        -((t.bbox.minZ + t.bbox.maxZ) * 0.5),
        (t.bbox.minY + t.bbox.maxY) * 0.5 - grid.sizeY * 0.5
      );
      line.userData = { targetId: t.id };
      this.bboxGroup.add(line);

      // Invisible hit volume for easy tap/click selection
      const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      const hitMesh = new THREE.Mesh(geo, hitMat);
      hitMesh.position.copy(line.position);
      hitMesh.userData = { targetId: t.id };
      this.bboxGroup.add(hitMesh);
    }
  }

  private createSliceTexture(
    width: number,
    height: number,
    sampler: (u: number, v: number) => number,
    colormap: ColormapId
  ): THREE.DataTexture {
    const lut = getColormapLUT(colormap);
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const val = Math.min(1, Math.max(0, sampler(x, y)));
        const li = Math.round(val * 255) * 3;
        const di = (y * width + x) * 4;
        data[di] = lut[li];
        data[di + 1] = lut[li + 1];
        data[di + 2] = lut[li + 2];
        data[di + 3] = val > 0.08 ? Math.round(115 + val * 115) : 36;
      }
    }
    const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
    tex.needsUpdate = true;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    return tex;
  }

  private updateSlices(
    grid: VoxelGrid3D,
    layers: LayerVisibility,
    colormap: ColormapId,
    sliceZDepth: number,
    sliceXPos: number,
    sliceYPos: number
  ): void {
    this.clearGroup(this.sliceGroup);
    this.sliceZMesh = null;
    this.sliceXMesh = null;
    this.sliceYMesh = null;

    const { nx, ny, nz, sizeX, sizeY, sizeZ } = grid;
    const field = layers.piHeatmap ? grid.fusedField : grid.voidField;

    // Horizontal Z Depth Slice
    if (layers.sliceZ) {
      const iz = Math.min(nz - 1, Math.max(0, Math.round((sliceZDepth / sizeZ) * (nz - 1))));
      const tex = this.createSliceTexture(nx, ny, (x, y) => field[iz * nx * ny + y * nx + x], colormap);
      const geo = new THREE.PlaneGeometry(sizeX, sizeY);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false });
      this.sliceZMesh = new THREE.Mesh(geo, mat);
      this.sliceZMesh.position.y = -Math.min(sizeZ, Math.max(0, sliceZDepth));
      this.sliceGroup.add(this.sliceZMesh);
    }

    // Vertical X Inline Slice
    if (layers.sliceX) {
      const ix = Math.min(nx - 1, Math.max(0, Math.round((sliceXPos / sizeX) * (nx - 1))));
      const tex = this.createSliceTexture(ny, nz, (y, z) => field[(nz - 1 - z) * nx * ny + y * nx + ix], colormap);
      const geo = new THREE.PlaneGeometry(sizeY, sizeZ);
      geo.rotateY(Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.56, side: THREE.DoubleSide, depthWrite: false });
      this.sliceXMesh = new THREE.Mesh(geo, mat);
      this.sliceXMesh.position.set(sliceXPos - sizeX * 0.5, -sizeZ * 0.5, 0);
      this.sliceGroup.add(this.sliceXMesh);
    }

    // Vertical Y Crossline Slice
    if (layers.sliceY) {
      const iy = Math.min(ny - 1, Math.max(0, Math.round((sliceYPos / sizeY) * (ny - 1))));
      const tex = this.createSliceTexture(nx, nz, (x, z) => field[(nz - 1 - z) * nx * ny + iy * nx + x], colormap);
      const geo = new THREE.PlaneGeometry(sizeX, sizeZ);
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.56, side: THREE.DoubleSide, depthWrite: false });
      this.sliceYMesh = new THREE.Mesh(geo, mat);
      this.sliceYMesh.position.set(0, -sizeZ * 0.5, sliceYPos - sizeY * 0.5);
      this.sliceGroup.add(this.sliceYMesh);
    }
  }

  private handleResize(): void {
    const w = Math.max(280, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private startLoop(): void {
    const tick = () => {
      this.animId = requestAnimationFrame(tick);
      // Smooth damped camera transitions
      this.spherical.radius += (this.targetSpherical.radius - this.spherical.radius) * 0.14;
      this.spherical.phi += (this.targetSpherical.phi - this.spherical.phi) * 0.14;
      this.spherical.theta += (this.targetSpherical.theta - this.spherical.theta) * 0.14;
      this.lookAt.lerp(this.targetLookAt, 0.14);

      const offset = new THREE.Vector3().setFromSpherical(this.spherical);
      this.camera.position.copy(this.lookAt).add(offset);
      this.camera.lookAt(this.lookAt);

      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  public dispose(): void {
    if (this.animId !== null) cancelAnimationFrame(this.animId);
    this.resizeObserver.disconnect();

    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerUp);
    el.removeEventListener('pointerleave', this.onPointerLeave);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('contextmenu', this.onContextMenu);

    this.probeMarker.geometry.dispose();
    (this.probeMarker.material as THREE.Material).dispose();
    this.scene.remove(this.probeMarker);

    this.clearGroup(this.frameGroup);
    this.clearGroup(this.meshGroup);
    this.clearGroup(this.sliceGroup);
    this.clearGroup(this.bboxGroup);
    this.clearGroup(this.measureGroup);
    this.clearGroup(this.compassGroup);
    this.clearGroup(this.markerGroup);
    this.terrainTexture?.dispose();
    this.renderer.dispose();
    if (el.parentNode === this.container) {
      this.container.removeChild(el);
    }
  }
}
