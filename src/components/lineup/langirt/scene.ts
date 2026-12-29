import {
  ACESFilmicToneMapping,
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  Raycaster,
  RingGeometry,
  Scene,
  Shape,
  SphereGeometry,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
  LatheGeometry,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { PartName, PlayerModel } from "./model";
import {
  blobTexture,
  fieldTexture,
  floorShadowTexture,
  netTexture,
  numberTexture,
  plateTexture,
  woodTexture,
} from "./textures";

/**
 * Langırt masası: gerçek 3B sahne (three.js) ve küçük oyun fiziği. React bilmez; FoosballTable.tsx kullanır.
 *
 * Masa koordinatı: x en (0..W), y boy (0 = uzak kale, L = yakın kale), z yukarı.
 * three.js karşılığı: (x - W/2, z, y - L/2); kamera yakın kalenin arkasında ve yukarıda durur.
 *
 * Çubuklar sürüklenince sağa sola kayar, dokununca bir tur döner ve önündeki topa vurur. Top duvarlardan ve ayaklardan
 * seker; kale ağzına girerse gol olur ve o takımın sayacında bir boncuk kayar.
 * Yalnızca bir şey değiştiğinde çizer; masa dururken işlemci ve pil harcamaz.
 */

// ---- Masa ölçüleri (masa birimi) ----
const W = 320;
const L = 690;
const T = 20; // duvar kalınlığı
const HW = 62; // duvar yüksekliği
const HR = 51.5; // çubuk yüksekliği
const DEPTH = 64; // kasanın saha altında kalan kısmı
const END_MARGIN = 62; // kaleci çubuğunun kale duvarına uzaklığı
const HANDLE = 58; // kolun duvardan taşması
const STUB = 12; // kolsuz uçtaki taşma: çubuk teleskopik, bu uç kaymaz
const GRIP_PLAY = 15; // tutamağın gidip gelme payı (duvara girmez, çerçeveden taşmaz)
const ROD_MARGIN = 20; // en dıştaki figürün yan duvara en çok yaklaşması
const GOALIE_TRAVEL = 72;
const BALL_R = 11;
const FOOT_R = 9;
const GOAL_W = 104;
const HEAD = 34; // çubuktan tepeye
const FOOT = -50; // çubuktan ayağa
const SPIN_MS = 720;
const BEADS = 10;

const SKIN = ["#D8A07A", "#C48A62", "#E6BA98", "#A97048"];
const HAIR = ["#2A1B12", "#15110F", "#4A2F1C", "#6A4526"];
const HAIR_STYLES: PartName[] = ["hairA", "hairB", "hairC"];
const KIT = [
  { shirt: "#8AAE37", dark: "#1C2620", number: "#16210F" }, // Yelekliler
  { shirt: "#E9EBE2", dark: "#22304A", number: "#22304A" }, // Yeleksizler
] as const;

export interface ManSpec {
  slot: number;
  /** Boş pozisyonda null. */
  seat: number | null;
}
export interface RodSpec {
  team: 0 | 1;
  depth: number;
  men: ManSpec[];
}
export interface LabelPlace {
  key: string;
  x: number;
  y: number;
  /** Etikete kalan genişlik ve yazı boyu (piksel). */
  room: number;
  size: number;
}
export interface TableEvents {
  onPick: (team: 0 | 1, slot: number) => void;
  onPlace: (labels: LabelPlace[], ball: { x: number; y: number; r: number }) => void;
  onGoal: (team: 0 | 1 | null) => void;
  onCursor: (cursor: "" | "grab" | "pointer") => void;
}

export const manKey = (team: 0 | 1, slot: number) => `${team}-${slot}`;

interface Man extends ManSpec {
  x0: number;
  body: Group;
  blob: Mesh;
}
interface Rod {
  team: 0 | 1;
  key: string;
  y: number;
  men: Man[];
  travel: number;
  off: number;
  target: number;
  spin: { t0: number; dir: number } | null;
  slide: Group; // kayan parça
  turn: Group; // dönen parça
  grip: Mesh;
  ends: Group; // kaymayan uçlar: teleskopik çubuk ve tutamak
  gripX: number;
}
type Press = {
  rod: Rod;
  man: Man | null;
  id: number;
  cx: number;
  cy: number;
  startX: number;
  startOff: number;
  lastT: number;
  moved: boolean;
};

const at = (x: number, y: number, z: number) => new Vector3(x - W / 2, z, y - L / 2);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function rodXs(count: number): number[] {
  return Array.from({ length: count }, (_, j) => ((j + 1) * W) / (count + 1));
}
function rodTravel(count: number): number {
  return count <= 1 ? GOALIE_TRAVEL : W - ROD_MARGIN - rodXs(count)[count - 1];
}

const CAM = at(W / 2, L + 372, 850);
const AIM = at(W / 2, L * 0.47, 0);
const SWAY = 30; // fareyle hafif bakış kayması

/** Kameranın görüş alanı: masanın bütün uç noktaları sığacak şekilde hesaplanır. */
const FRAME = (() => {
  const cam = new PerspectiveCamera();
  cam.position.copy(CAM);
  cam.lookAt(AIM);
  cam.updateMatrixWorld();
  const inv = cam.matrixWorld.clone().invert();
  const out = T + HANDLE + GRIP_PLAY + 2;
  const pts = [
    at(-out, 0, HR),
    at(W + out, 0, HR),
    at(-out, L - END_MARGIN, HR),
    at(W + out, L - END_MARGIN, HR),
    at(W / 2, END_MARGIN, HR + HEAD + 30),
    at(-T, L + T, -DEPTH),
    at(W + T, L + T, -DEPTH),
    at(-T, -T, HW),
  ].map((p) => p.applyMatrix4(inv));
  const xs = pts.map((p) => p.x / -p.z);
  const ys = pts.map((p) => p.y / -p.z);
  const half = Math.max(...xs.map(Math.abs)) + 0.006;
  return { left: -half, right: half, top: Math.max(...ys) + 0.006, bottom: Math.min(...ys) - 0.022 };
})();
export const TABLE_ASPECT = (FRAME.right - FRAME.left) / (FRAME.top - FRAME.bottom);

export class FoosballScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera();
  private rods: Rod[] = [];
  private rodsRoot = new Group();
  private junk: { dispose(): void }[] = [];
  private numbers = new Map<string, MeshStandardMaterial>();
  private ring: Mesh;
  private ballMesh: Mesh;
  private ballBlob: Mesh;
  private beads: Mesh[][] = [[], []];
  private score: [number, number] = [0, 0];
  private size = { w: 1, h: 1 };
  private frame = 0;
  private last = 0;
  private timers = new Set<number>();
  private picked: string | null = null;
  private press: Press | null = null;
  private ball = { x: W / 2, y: L / 2, vx: 0, vy: 0, rolling: false, held: false, gone: false };
  private restY = L / 2;
  private reach = 60;
  private sway = { x: 0, y: 0, tx: 0, ty: 0 };
  private ray = new Raycaster();
  private font: string;
  private still: boolean;
  private mat: ReturnType<FoosballScene["materials"]>;
  private geo: ReturnType<FoosballScene["geometries"]>;

  constructor(
    private canvas: HTMLCanvasElement,
    private model: PlayerModel,
    private ballMap: Texture,
    private events: TableEvents,
    options: { font: string; reducedMotion: boolean }
  ) {
    this.font = options.font;
    this.still = options.reducedMotion;
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
    const r = this.renderer;
    r.toneMapping = ACESFilmicToneMapping;
    r.toneMappingExposure = 0.9;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;

    const pmrem = new PMREMGenerator(r);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.03);
    this.scene.environment = env.texture;
    this.scene.environmentIntensity = 0.34;
    room.dispose();
    pmrem.dispose();
    this.junk.push(env);

    this.mat = this.materials();
    this.geo = this.geometries();
    this.lights();
    this.buildTable();
    this.scene.add(this.rodsRoot);

    this.ring = new Mesh(this.keep(new RingGeometry(18, 22.5, 48)), this.mat.ring);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    this.scene.add(this.ring);

    this.ballMesh = new Mesh(this.keep(new SphereGeometry(BALL_R, 40, 28)), this.mat.ball);
    this.ballMesh.castShadow = true;
    this.ballMesh.receiveShadow = true;
    this.ballMesh.rotation.set(0.5, 0.35, 0.1);
    this.ballBlob = this.blob(30, 30);
    this.scene.add(this.ballMesh, this.ballBlob);

    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onCancel);
    canvas.addEventListener("pointerleave", this.onLeave);
  }

  // ---------- Kaynaklar ----------

  private keep<D extends { dispose(): void }>(d: D): D {
    this.junk.push(d);
    return d;
  }

  private materials() {
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const wood = this.keep(woodTexture(aniso));
    wood.repeat.set(1 / 420, 1 / 105);
    const plastic = (color: string, roughness = 0.5, clearcoat = 0.3) =>
      this.keep(new MeshPhysicalMaterial({ color, roughness, clearcoat, clearcoatRoughness: 0.35, vertexColors: true }));
    return {
      wood: this.keep(
        new MeshPhysicalMaterial({
          map: wood,
          bumpMap: wood,
          bumpScale: 0.6,
          roughness: 0.52,
          clearcoat: 0.3,
          clearcoatRoughness: 0.3,
        })
      ),
      field: this.keep(
        new MeshPhysicalMaterial({
          map: this.keep(fieldTexture(W, L, GOAL_W, aniso)),
          roughness: 0.85,
          clearcoat: 0.12,
          clearcoatRoughness: 0.35,
        })
      ),
      chrome: this.keep(new MeshStandardMaterial({ color: "#E3E6E8", metalness: 1, roughness: 0.16, envMapIntensity: 2 })),
      brass: this.keep(new MeshStandardMaterial({ color: "#C9A257", metalness: 1, roughness: 0.28, envMapIntensity: 1.9 })),
      rubber: this.keep(new MeshStandardMaterial({ color: "#17191A", roughness: 0.62 })),
      gripHot: this.keep(new MeshStandardMaterial({ color: "#33383A", roughness: 0.55 })),
      net: this.keep(new MeshBasicMaterial({ map: this.keep(netTexture()), toneMapped: false })),
      blob: this.keep(new MeshBasicMaterial({ map: this.keep(blobTexture()), transparent: true, depthWrite: false, opacity: 0.6 })),
      ring: this.keep(new MeshBasicMaterial({ color: "#E3BC62", transparent: true, opacity: 0.95, depthWrite: false })),
      ball: this.keep(
        new MeshPhysicalMaterial({ map: this.keep(this.ballMap), roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.3 })
      ),
      ghost: this.keep(
        new MeshStandardMaterial({ color: "#DDE3D3", transparent: true, opacity: 0.2, depthWrite: false, roughness: 0.8 })
      ),
      kit: KIT.map((k) => ({
        shirt: plastic(k.shirt, 0.56, 0.22),
        dark: plastic(k.dark, 0.5, 0.25),
      })),
      skin: SKIN.map((c) => plastic(c, 0.5, 0.2)),
      hair: HAIR.map((c) => plastic(c, 0.42, 0.3)),
      boots: plastic("#17191B", 0.3, 0.6),
      eyes: plastic("#E8E4DA", 0.25, 0.5),
      pupils: plastic("#1E140D", 0.2, 0.7),
      band: plastic("#D9AE4C", 0.45, 0.3),
    };
  }

  private geometries() {
    // Lastik tutamak: parmak yivleriyle döndürülmüş profil; ekseni x'e yatırılır.
    const profile: Vector2[] = [new Vector2(0, 0), new Vector2(4.6, 0)];
    for (let i = 0; i <= 44; i++) {
      const u = i / 44;
      const ridge = u > 0.12 && u < 0.86 ? 0.55 * Math.cos(u * Math.PI * 2 * 9) : 0;
      profile.push(new Vector2(6.4 + 1.5 * Math.sin(u * Math.PI) + ridge, 0.8 + u * 38));
    }
    profile.push(new Vector2(5.4, 40.2), new Vector2(3.6, 41), new Vector2(0, 41));
    const grip = this.keep(new LatheGeometry(profile, 28));
    grip.rotateZ(-Math.PI / 2);
    const tube = (r: number, len: number, seg = 24) => {
      const g = this.keep(new CylinderGeometry(r, r, len, seg));
      g.rotateZ(Math.PI / 2);
      return g;
    };
    const cap = this.keep(new SphereGeometry(5, 20, 14));
    cap.scale(1.15, 1, 1);
    return { grip, cap, rod: tube(3, 1), bumper: tube(5.4, 7), collar: tube(4.6, 3), blob: this.keep(new PlaneGeometry(1, 1)) };
  }

  private blob(w: number, h: number): Mesh {
    const m = new Mesh(this.geo.blob, this.mat.blob);
    m.rotation.x = -Math.PI / 2;
    m.scale.set(w, h, 1);
    m.renderOrder = 1;
    return m;
  }

  private lights() {
    this.scene.add(new HemisphereLight("#F3F6EA", "#2C3826", 0.4));
    // Masanın üstündeki sıcak lamba: solda, biraz kameraya yakın. Bütün gölgeler ondan.
    const key = new DirectionalLight("#FFF0D8", 3.1);
    key.position.set(-230, 620, 250);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -330, right: 330, top: 400, bottom: -400, near: 200, far: 1200 });
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.7;
    key.shadow.radius = 3.2;
    key.shadow.intensity = 0.95;
    // Arkadan soğuk ışık: omuz ve saçların kenarını ayırır.
    const rim = new DirectionalLight("#BFD6FF", 0.95);
    rim.position.set(260, 330, -520);
    this.scene.add(key, rim);
  }

  // ---------- Masa ----------

  private add(geometry: BufferGeometry, material: Material | Material[], p: Vector3) {
    const m = new Mesh(this.keep(geometry), material);
    m.position.copy(p);
    m.castShadow = true;
    m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }

  private buildTable() {
    const { wood, field, brass, chrome, rubber, net } = this.mat;

    const pitch = this.add(new PlaneGeometry(W, L), field, at(W / 2, L / 2, 0));
    pitch.rotation.x = -Math.PI / 2;
    pitch.castShadow = false;

    // Dört kiriş, köşelerde gönye birleşim; damar her kirişin boyunca gider.
    const rail = (len: number) => {
      const s = new Shape();
      s.moveTo(-len / 2 - T, -T / 2);
      s.lineTo(len / 2 + T, -T / 2);
      s.lineTo(len / 2, T / 2);
      s.lineTo(-len / 2, T / 2);
      s.closePath();
      const g = new ExtrudeGeometry(s, {
        depth: HW + DEPTH - 3,
        bevelEnabled: true,
        bevelThickness: 1.5,
        bevelSize: 1.5,
        bevelOffset: -1.5,
        bevelSegments: 3,
      });
      g.rotateX(-Math.PI / 2); // kalınlık yukarı; şeklin +y'si uzağa (-z) bakar
      return g;
    };
    const y0 = -DEPTH + 1.5;
    this.add(rail(W), wood, at(W / 2, L + T / 2, y0));
    this.add(rail(W), wood, at(W / 2, -T / 2, y0)).rotation.y = Math.PI;
    this.add(rail(L), wood, at(-T / 2, L / 2, y0)).rotation.y = -Math.PI / 2;
    this.add(rail(L), wood, at(W + T / 2, L / 2, y0)).rotation.y = Math.PI / 2;

    // Pirinç köşe parçaları
    for (const [sx, x] of [[-1, -T], [1, W + T]] as const)
      for (const [sy, y] of [[-1, -T], [1, L + T]] as const) {
        const s = new Shape();
        s.moveTo(0, 0);
        s.lineTo(24, 0);
        s.quadraticCurveTo(22, 8, 13, 9);
        s.quadraticCurveTo(9, 13, 8, 22);
        s.lineTo(0, 24);
        s.closePath();
        const g = new ExtrudeGeometry(s, { depth: 1, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.5, bevelSegments: 2 });
        g.rotateX(-Math.PI / 2);
        const corner = this.add(g, brass, at(x, y, HW + 0.2));
        // Şekil +x ve -z yönüne açılır; her köşede içeri baksın.
        corner.rotation.y = sx < 0 ? (sy > 0 ? 0 : -Math.PI / 2) : sy > 0 ? Math.PI / 2 : Math.PI;
      }

    // Uzak kale: file, krom çerçeve
    const goalH = 38;
    this.add(new PlaneGeometry(GOAL_W, goalH), net, at(W / 2, 0.4, goalH / 2)).castShadow = false;
    this.add(new CylinderGeometry(2, 2, GOAL_W + 4, 16), chrome, at(W / 2, 1.6, goalH)).rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) this.add(new CylinderGeometry(2, 2, goalH, 16), chrome, at(W / 2 + (s * (GOAL_W + 2)) / 2, 1.6, goalH / 2));

    // Ön yüz: isim levhası
    const plate = this.keep(
      new MeshStandardMaterial({
        map: this.keep(plateTexture("GTU HALISAHA", this.font)),
        metalness: 0.55,
        roughness: 0.36,
        envMapIntensity: 1.6,
      })
    );
    this.add(new BoxGeometry(150, 26, 1.6), [wood, wood, wood, wood, plate, wood], at(W / 2, L + T + 0.6, 6));

    // Skor boncukları: uzak kirişte Yeleksizler, yakın kirişte Yelekliler
    const bead = this.keep(new SphereGeometry(5.2, 20, 14));
    bead.scale(0.82, 1, 1);
    for (const team of [0, 1] as const) {
      const y = team === 0 ? L + T / 2 : -T / 2;
      this.add(new CylinderGeometry(1.1, 1.1, 170, 12), chrome, at(W / 2, y, HW + 6)).rotation.z = Math.PI / 2;
      for (const s of [-1, 1]) this.add(new CylinderGeometry(2.6, 3.2, 9, 16), chrome, at(W / 2 + s * 85, y, HW + 3.5));
      for (let i = 0; i < BEADS; i++) {
        const m = new Mesh(bead, this.keep(new MeshPhysicalMaterial({ color: KIT[team].shirt, roughness: 0.35, clearcoat: 0.6 })));
        m.castShadow = true;
        m.position.copy(at(0, y, HW + 6));
        this.scene.add(m);
        this.beads[team].push(m);
      }
    }
    this.placeBeads(1);

    // Ayaklar: köşelerde lastik taban
    for (const x of [-T + 14, W + T - 14]) this.add(new CylinderGeometry(9, 10, 6, 24), rubber, at(x, L + T - 14, -DEPTH - 2));

    // Yere düşen gölge
    const blur = 34;
    const floor = new Mesh(
      this.keep(new PlaneGeometry(W + 2 * T + 4 * blur, L + 2 * T + 4 * blur)),
      this.keep(
        new MeshBasicMaterial({
          map: this.keep(floorShadowTexture(W + 2 * T, L + 2 * T, blur)),
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        })
      )
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.copy(at(W / 2 + 8, L / 2 - 4, -DEPTH - 5));
    floor.renderOrder = -1;
    this.scene.add(floor);
  }

  /** Boncuklar sayıya göre soldan sağa ayrılır; k: hedefe yaklaşma oranı. Yerine oturunca true. */
  private placeBeads(k: number): boolean {
    let done = true;
    for (const team of [0, 1] as const)
      this.beads[team].forEach((b, i) => {
        const goals = this.score[team];
        const tx = i < goals ? -78 + i * 8.7 : 78 - (BEADS - 1 - i) * 8.7;
        const d = tx - b.position.x;
        b.position.x = Math.abs(d) < 0.15 ? tx : b.position.x + d * k;
        if (b.position.x !== tx) done = false;
      });
    return done;
  }

  // ---------- Çubuklar ve oyuncular ----------

  setRods(specs: RodSpec[]) {
    const before = new Map(this.rods.map((r) => [r.key, r.off]));
    for (const r of this.rods) this.scene.remove(...r.men.map((m) => m.blob));
    this.rodsRoot.clear();
    this.press = null;
    const n = specs.length;
    this.rods = specs.map((spec, i) => {
      const y = n === 1 ? L / 2 : END_MARGIN + (i * (L - 2 * END_MARGIN)) / (n - 1);
      const xs = rodXs(spec.men.length);
      const travel = rodTravel(spec.men.length);
      const key = `${spec.team}-${spec.depth}`;
      const off = clamp(before.get(key) ?? 0, -travel, travel);
      const slide = new Group();
      const turn = new Group();
      slide.add(turn);
      slide.position.copy(at(W / 2 + off, y, HR));

      const right = spec.team === 0;
      const inner = -W / 2 - T - STUB;
      const outer = W / 2 + T + HANDLE - 6;
      const [a, b] = right ? [inner, outer] : [-outer, -inner];
      const bar = new Mesh(this.geo.rod, this.mat.chrome);
      bar.scale.x = b - a;
      bar.position.x = (a + b) / 2;
      const grip = new Mesh(this.geo.grip, this.mat.rubber);
      const gripX = (right ? 1 : -1) * (W / 2 + T + HANDLE - 41);
      if (!right) grip.rotation.y = Math.PI;
      const cap = new Mesh(this.geo.cap, this.mat.rubber);
      cap.position.x = right ? a : b;
      const ends = new Group();
      ends.add(bar, grip, cap);
      turn.add(ends);

      // Tek figürlü çubukta duvara dayanan lastik takozlar
      if (spec.men.length === 1)
        for (const s of [-1, 1]) {
          const bumper = new Mesh(this.geo.bumper, this.mat.rubber);
          bumper.position.x = s * (W / 2 - travel - 3.5);
          turn.add(bumper);
        }

      const men = spec.men.map((m, j): Man => {
        const body = this.buildMan(spec.team, m.seat);
        body.position.x = xs[j] - W / 2;
        turn.add(body);
        const blob = this.blob(44, 34);
        blob.visible = m.seat !== null;
        this.scene.add(blob);
        return { ...m, x0: xs[j], body, blob };
      });
      slide.traverse((o: Object3D) => {
        const mesh = o as Mesh;
        if (mesh.isMesh && mesh.material !== this.mat.ghost) mesh.castShadow = mesh.receiveShadow = true;
      });
      this.rodsRoot.add(slide);

      // Duvardaki yataklar sabittir
      for (const x of [0, W]) {
        const collar = new Mesh(this.geo.collar, this.mat.rubber);
        collar.scale.set(1, 1.5, 1.5);
        collar.position.copy(at(x, y, HR));
        const outside = collar.clone();
        outside.position.copy(at(x === 0 ? -T : W + T, y, HR));
        this.rodsRoot.add(collar, outside);
      }
      return { team: spec.team, key, y, men, travel, off, target: off, spin: null, slide, turn, grip, ends, gripX };
    });

    // Top, ortaya en yakın iki çubuğun arasında durur; komşu iki çubuk aradaki boşluğu birlikte kapatır.
    let best = Infinity;
    for (let i = 0; i < this.rods.length - 1; i++) {
      const mid = (this.rods[i].y + this.rods[i + 1].y) / 2;
      if (Math.abs(mid - L / 2) < best) {
        best = Math.abs(mid - L / 2);
        this.restY = mid;
      }
    }
    this.reach = Math.max(46, (n > 1 ? (L - 2 * END_MARGIN) / (n - 1) : L / 2) * 0.58);
    this.resetBall();
    this.setPicked(this.picked);
  }

  private buildMan(team: 0 | 1, seat: number | null): Group {
    const g = new Group();
    g.rotation.y = team === 0 ? Math.PI : 0; // Yelekliler uzak kaleye bakar
    const put = (part: PartName, material: Material) => g.add(new Mesh(this.model[part], material));
    if (seat === null) {
      for (const p of ["shirt", "skin", "hairB", "shorts", "socks", "boots"] as PartName[]) put(p, this.mat.ghost);
      return g;
    }
    // Ten, saç rengi ve saç biçimi oyuncunun sırasına göre; aynı oyuncu hep aynı görünür.
    const kit = this.mat.kit[team];
    const hair = this.mat.hair[(seat * 7 + 1) % HAIR.length];
    put("shirt", kit.shirt);
    put("trim", kit.dark);
    put("shorts", kit.dark);
    put("socks", kit.shirt);
    put("skin", this.mat.skin[(seat * 5 + 3) % SKIN.length]);
    put(HAIR_STYLES[seat % HAIR_STYLES.length], hair);
    put("brows", hair);
    put("eyes", this.mat.eyes);
    put("pupils", this.mat.pupils);
    put("boots", this.mat.boots);
    if (seat === 1) put("band", this.mat.band);
    const number = this.numberMaterial(team, seat);
    put("front", number);
    put("back", number);
    return g;
  }

  private numberMaterial(team: 0 | 1, seat: number): Material {
    const key = `${team}-${seat}`;
    let m = this.numbers.get(key);
    if (!m) {
      const map: Texture = this.keep(numberTexture(seat, KIT[team].number, this.font));
      m = this.keep(
        new MeshStandardMaterial({ map, transparent: true, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false })
      );
      this.numbers.set(key, m);
    }
    return m;
  }

  setPicked(key: string | null) {
    this.picked = key;
    this.wake();
  }

  // ---------- Çizim ----------

  resize(w: number, h: number, dpr: number) {
    if (w < 2 || h < 2) return;
    this.size = { w, h };
    this.renderer.setPixelRatio(Math.min(2, dpr));
    this.renderer.setSize(w, h, false);
    this.wake();
  }

  private wake() {
    if (!this.frame) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number) => {
    this.frame = 0;
    const dt = clamp((now - this.last) / 1000, 0.001, 0.25);
    this.last = now;
    const busy = this.update(now, dt);
    this.draw();
    if (busy) this.frame = requestAnimationFrame(this.tick);
  };

  private update(now: number, dt: number): boolean {
    let busy = false;
    for (const r of this.rods) {
      if (r.off !== r.target) {
        const d = r.target - r.off;
        this.slideRod(r, Math.abs(d) < 0.3 ? r.target : r.off + d * Math.min(1, dt * 16), dt);
        busy = true;
      }
      if (r.spin) {
        const p = clamp((now - r.spin.t0) / SPIN_MS, 0, 1);
        r.turn.rotation.x = p >= 1 ? 0 : r.spin.dir * (1 - Math.pow(1 - p, 3)) * Math.PI * 2;
        if (p >= 1) r.spin = null;
        else busy = true;
      }
      r.slide.position.x = r.off;
      r.ends.position.x = -r.off;
      r.grip.position.x = r.gripX + (r.travel ? (r.off / r.travel) * GRIP_PLAY : 0);
    }
    if (this.ball.rolling) {
      // Küçük adımlarla: yavaş cihazda da aynı hızda gider, figürlerin içinden geçmez.
      const steps = Math.ceil(dt / 0.012);
      for (let i = 0; i < steps && this.ball.rolling; i++) this.roll(dt / steps);
      busy = true;
    }
    if (!this.placeBeads(Math.min(1, dt * 7))) busy = true;
    const s = this.sway;
    if (Math.abs(s.tx - s.x) + Math.abs(s.ty - s.y) > 0.002) {
      s.x += (s.tx - s.x) * Math.min(1, dt * 5);
      s.y += (s.ty - s.y) * Math.min(1, dt * 5);
      busy = true;
    }
    return busy;
  }

  private aimCamera() {
    const c = this.camera;
    c.position.set(CAM.x + this.sway.x * SWAY, CAM.y - this.sway.y * SWAY * 0.5, CAM.z);
    c.lookAt(AIM);
    const n = 200;
    c.near = n;
    c.far = 2400;
    c.projectionMatrix.makePerspective(FRAME.left * n, FRAME.right * n, FRAME.top * n, FRAME.bottom * n, n, 2400, c.coordinateSystem);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.updateMatrixWorld();
  }

  private toScreen(p: Vector3): { x: number; y: number } {
    p.project(this.camera);
    return { x: ((p.x + 1) / 2) * this.size.w, y: ((1 - p.y) / 2) * this.size.h };
  }

  private draw() {
    this.aimCamera();
    const b = this.ball;
    this.ballMesh.visible = this.ballBlob.visible = !b.gone;
    this.ballMesh.position.copy(at(b.x, b.y, BALL_R));
    this.ballBlob.position.copy(at(b.x, b.y, 0.5));
    this.ballBlob.visible &&= b.y > 0 && b.y < L;

    const labels: LabelPlace[] = [];
    this.ring.visible = false;
    for (const r of this.rods) {
      const step = W / (r.men.length + 1);
      for (const m of r.men) {
        const x = m.x0 + r.off;
        m.blob.position.copy(at(x, r.y, 0.4));
        const key = manKey(r.team, m.slot);
        if (key === this.picked) {
          this.ring.visible = true;
          this.ring.position.copy(at(x, r.y, 0.9));
        }
        const top = this.toScreen(at(x, r.y, HR + HEAD + 3));
        const px = this.toScreen(at(x + 10, r.y, HR + HEAD + 3)).x - top.x; // 10 birim kaç piksel
        labels.push({ key, x: top.x, y: top.y, room: (Math.min(step, 150) * px) / 10 - 3, size: clamp(px * 0.82, 9.5, 14.5) });
      }
    }
    const c = this.toScreen(at(b.x, b.y, BALL_R));
    const edge = this.toScreen(at(b.x + BALL_R, b.y, BALL_R));
    this.events.onPlace(labels, { ...c, r: edge.x - c.x });
    this.renderer.render(this.scene, this.camera);
  }

  // ---------- Çubuk hareketi ----------

  private feet(): { x: number; y: number }[] {
    return this.rods.flatMap((r) => (r.spin ? [] : r.men.map((m) => ({ x: m.x0 + r.off, y: r.y }))));
  }

  private slideRod(r: Rod, to: number, dt: number) {
    const next = clamp(to, -r.travel, r.travel);
    const delta = next - r.off;
    r.off = next;
    const b = this.ball;
    if (delta === 0 || b.gone || b.held) return;
    // Kayan figür topa çarparsa topu iter.
    for (const m of r.men) {
      const fx = m.x0 + next;
      const dy = b.y - r.y;
      const min = BALL_R + FOOT_R;
      if (Math.hypot(b.x - fx, dy) < min) {
        b.x = clamp(fx + Math.sign(delta) * Math.sqrt(Math.max(0, min * min - dy * dy)), BALL_R, W - BALL_R);
        this.kick(clamp(delta / Math.max(dt, 0.008), -1200, 1200) * 1.1, dy * 4 + (Math.random() - 0.5) * 80);
      }
    }
  }

  spinRod(index: number) {
    const r = this.rods[index];
    if (!r || this.still || r.spin) return;
    const b = this.ball;
    const men = r.men.map((m) => m.x0 + r.off);
    const near = men.reduce((p, x) => (Math.abs(x - b.x) < Math.abs(p - b.x) ? x : p), men[0] ?? W / 2);
    const hits = !b.gone && !b.held && Math.abs(r.y - b.y) <= this.reach && Math.abs(near - b.x) <= BALL_R + 20;
    // Ayak topun olduğu tarafa savrulur; top yoksa rakip kaleye doğru.
    const toward = (hits ? Math.sign(b.y - r.y) : 0) || (r.team === 0 ? -1 : 1);
    r.spin = { t0: performance.now(), dir: -toward };
    if (hits) {
      const side = (b.x - near) * 9 + (Math.random() - 0.5) * 120;
      this.later(90, () => this.kick(side, toward * (750 + Math.random() * 250)));
    }
    this.wake();
  }

  nudgeRod(index: number, by: number) {
    const r = this.rods[index];
    if (!r) return;
    r.target = clamp(r.target + by, -r.travel, r.travel);
    if (this.still) r.off = r.target;
    this.wake();
  }

  highlightRod(index: number | null) {
    this.rods.forEach((r, i) => (r.grip.material = i === index ? this.mat.gripHot : this.mat.rubber));
    this.wake();
  }

  // ---------- Top ----------

  private later(ms: number, run: () => void) {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      run();
    }, ms);
    this.timers.add(id);
  }

  private resetBall() {
    Object.assign(this.ball, { x: W / 2, y: this.restY, vx: 0, vy: 0, rolling: false, held: false, gone: false });
    this.events.onGoal(null);
    this.wake();
  }

  private kick(vx: number, vy: number) {
    if (this.ball.gone || this.ball.held) return;
    Object.assign(this.ball, { vx, vy, rolling: true });
    this.wake();
  }

  nudgeBall() {
    if (this.still) return;
    const a = Math.random() * Math.PI * 2;
    this.kick(Math.cos(a) * 420, Math.sin(a) * 620);
  }

  private spinBall(dx: number, dy: number) {
    const d = Math.hypot(dx, dy);
    if (d < 1e-4) return;
    // Kaymadan yuvarlanma: dönme ekseni gidişe dik.
    this.ballMesh.quaternion.premultiply(new Quaternion().setFromAxisAngle(new Vector3(dy / d, 0, -dx / d), d / BALL_R));
  }

  private roll(dt: number) {
    const b = this.ball;
    const x0 = b.x;
    const y0 = b.y;
    const friction = Math.exp(-1.5 * dt);
    b.vx *= friction;
    b.vy *= friction;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const mouth = Math.abs(b.x - W / 2) < GOAL_W / 2 - BALL_R * 0.7;
    const inGoal = b.y < BALL_R * 0.4 || b.y > L - BALL_R * 0.4;
    if (!inGoal)
      for (const f of this.feet()) {
        const dx = b.x - f.x;
        const dy = b.y - f.y;
        const d = Math.hypot(dx, dy);
        const min = BALL_R + FOOT_R;
        if (d > 0 && d < min) {
          const nx = dx / d;
          const ny = dy / d;
          b.x = f.x + nx * min;
          b.y = f.y + ny * min;
          const vn = b.vx * nx + b.vy * ny;
          if (vn < 0) {
            b.vx -= 1.7 * vn * nx;
            b.vy -= 1.7 * vn * ny;
          }
        }
      }
    if (b.x < BALL_R || b.x > W - BALL_R) {
      b.x = clamp(b.x, BALL_R, W - BALL_R);
      b.vx *= -0.75;
    }
    if ((b.y < BALL_R || b.y > L - BALL_R) && !mouth && !inGoal) {
      b.y = clamp(b.y, BALL_R, L - BALL_R);
      b.vy *= -0.75;
    }
    if (inGoal) {
      // Çizgiyi geçen top kaleye girer: yavaşlayamaz, yana kaçamaz.
      b.vy = b.y < L / 2 ? Math.min(b.vy, -160) : Math.max(b.vy, 160);
      b.x = clamp(b.x, W / 2 - GOAL_W / 2 + BALL_R, W / 2 + GOAL_W / 2 - BALL_R);
      if (b.y < -BALL_R || b.y > L + BALL_R) {
        const scorer: 0 | 1 = b.y < 0 ? 0 : 1; // uzak kale Yeleksizlerin
        this.score[scorer] = this.score[scorer] >= BEADS ? 1 : this.score[scorer] + 1;
        b.gone = true;
        b.rolling = false;
        this.events.onGoal(scorer);
        this.later(1500, () => this.resetBall());
        return;
      }
    }
    this.spinBall(b.x - x0, b.y - y0);
    if (Math.hypot(b.vx, b.vy) < 14) {
      if (this.reachable()) b.rolling = false;
      else {
        // Kimsenin yetişemediği köşe: gerçek masalardaki eğim gibi top ortaya doğru kendiliğinden yuvarlanır.
        const tx = W / 2 - b.x;
        const ty = this.restY - b.y;
        b.vx = Math.sign(tx) * clamp(Math.abs(tx) * 1.6, 90, 260);
        b.vy = Math.sign(ty) * clamp(Math.abs(ty) * 0.5, 60, 200);
      }
    }
  }

  private reachable(): boolean {
    const hit = BALL_R + 20;
    return this.rods.some(
      (r) =>
        r.men.length > 0 &&
        Math.abs(r.y - this.ball.y) <= this.reach &&
        this.ball.x >= r.men[0].x0 - r.travel - hit &&
        this.ball.x <= r.men[r.men.length - 1].x0 + r.travel + hit
    );
  }

  /** Topu tutma: FoosballTable'daki top düğmesi çağırır. Kale anında tutulamaz. */
  grabBall(): boolean {
    if (this.ball.gone) return false;
    Object.assign(this.ball, { vx: 0, vy: 0, rolling: false, held: true });
    return true;
  }

  moveBall(clientX: number, clientY: number) {
    const b = this.ball;
    if (!b.held) return;
    const p = this.pointOn(clientX, clientY, "table");
    if (!p) return;
    const x = clamp(p.x, BALL_R, W - BALL_R);
    const y = clamp(p.y, BALL_R, L - BALL_R);
    this.spinBall(x - b.x, y - b.y);
    b.x = x;
    b.y = y;
    this.wake();
  }

  /** Bırakınca durur; savurarak bırakılırsa (ekran hızı px/sn) o yöne gider. */
  releaseBall(vx: number, vy: number) {
    const b = this.ball;
    if (!b.held) return;
    b.held = false;
    for (const f of this.feet()) {
      const dx = b.x - f.x;
      const dy = b.y - f.y;
      const d = Math.hypot(dx, dy) || 0.01;
      const min = BALL_R + FOOT_R;
      if (d < min) {
        b.x = clamp(f.x + (dx / d) * min, BALL_R, W - BALL_R);
        b.y = clamp(f.y + (dy / d) * min, BALL_R, L - BALL_R);
      }
    }
    const k = (FRAME.right - FRAME.left) * CAM.distanceTo(AIM) * (1 / this.size.w); // piksel → masa birimi
    const speed = Math.hypot(vx, vy) * k;
    const cut = speed > 1100 ? 1100 / speed : 1;
    if (speed > 80) this.kick(vx * k * cut, vy * k * cut * 1.3);
    this.wake();
  }

  // ---------- İşaretçi ----------

  /** Ekrandaki noktanın masadaki karşılığı: saha düzlemi ya da verilen y'deki dikey düzlem. */
  private pointOn(clientX: number, clientY: number, plane: "table" | number): { x: number; y: number } | null {
    const box = this.canvas.getBoundingClientRect();
    const ndc = new Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2);
    this.ray.setFromCamera(ndc, this.camera);
    const { origin: o, direction: d } = this.ray.ray;
    const t = plane === "table" ? (BALL_R - o.y) / d.y : (plane - L / 2 - o.z) / d.z;
    if (!Number.isFinite(t) || t < 0) return null;
    return { x: o.x + d.x * t + W / 2, y: o.z + d.z * t + L / 2 };
  }

  private find(clientX: number, clientY: number, touch: boolean): { rod: Rod; man: Man | null } | null {
    const box = this.canvas.getBoundingClientRect();
    const px = clientX - box.left;
    const py = clientY - box.top;
    // Yakındaki oyuncu uzaktakinin önündedir: yakından uzağa bakılır.
    for (let i = this.rods.length - 1; i >= 0; i--) {
      const r = this.rods[i];
      for (const m of r.men) {
        const x = m.x0 + r.off;
        const top = this.toScreen(at(x, r.y, HR + HEAD));
        const foot = this.toScreen(at(x, r.y, HR + FOOT));
        const unit = (this.toScreen(at(x + 10, r.y, HR)).x - this.toScreen(at(x, r.y, HR)).x) / 10;
        if (Math.abs(px - top.x) < Math.max(18 * unit, touch ? 17 : 0) && py > top.y - (touch ? 16 : 3) && py < foot.y + 3) {
          return { rod: r, man: m };
        }
      }
    }
    let best: Rod | null = null;
    let bestD = touch ? 22 : 13;
    for (const r of this.rods) {
      const d = Math.abs(py - this.toScreen(at(W / 2, r.y, HR)).y);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
    if (!best) return null;
    const x = this.pointOn(clientX, clientY, best.y)?.x ?? NaN;
    return x > -T - HANDLE - 30 && x < W + T + HANDLE + 30 ? { rod: best, man: null } : null;
  }

  private onDown = (e: PointerEvent) => {
    if (e.button > 0 || this.press) return;
    const hit = this.find(e.clientX, e.clientY, e.pointerType !== "mouse");
    const p = hit && this.pointOn(e.clientX, e.clientY, hit.rod.y);
    if (!hit || !p) return;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // desteklenmezse sürükleme yine çalışır
    }
    this.press = {
      ...hit,
      id: e.pointerId,
      cx: e.clientX,
      cy: e.clientY,
      startX: p.x,
      startOff: hit.rod.off,
      lastT: performance.now(),
      moved: false,
    };
  };

  private onMove = (e: PointerEvent) => {
    const d = this.press;
    if (d && d.id === e.pointerId) {
      if (!d.moved && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < 6) return;
      d.moved = true;
      const p = this.pointOn(e.clientX, e.clientY, d.rod.y);
      if (!p) return;
      const now = performance.now();
      this.slideRod(d.rod, d.startOff + p.x - d.startX, (now - d.lastT) / 1000);
      d.rod.target = d.rod.off;
      d.lastT = now;
      this.wake();
      return;
    }
    if (e.pointerType !== "mouse") return;
    const hit = this.find(e.clientX, e.clientY, false);
    this.events.onCursor(hit ? (hit.man ? "pointer" : "grab") : "");
    if (!this.still) {
      const box = this.canvas.getBoundingClientRect();
      this.sway.tx = clamp(((e.clientX - box.left) / box.width) * 2 - 1, -1, 1);
      this.sway.ty = clamp(((e.clientY - box.top) / box.height) * 2 - 1, -1, 1);
      this.wake();
    }
  };

  private onUp = (e: PointerEvent) => {
    const d = this.press;
    if (!d || d.id !== e.pointerId) return;
    this.press = null;
    if (d.moved) return;
    if (d.man) this.events.onPick(d.rod.team, d.man.slot);
    else this.spinRod(this.rods.indexOf(d.rod));
  };

  /** Tarayıcı hareketi sayfa kaydırmaya çevirdi: dokunma sayılmaz. */
  private onCancel = (e: PointerEvent) => {
    if (this.press?.id === e.pointerId) this.press = null;
  };

  private onLeave = () => {
    this.events.onCursor("");
    this.sway.tx = this.sway.ty = 0;
    this.wake();
  };

  dispose() {
    cancelAnimationFrame(this.frame);
    this.frame = -1; // wake() artık bir şey başlatmaz
    this.timers.forEach((t) => window.clearTimeout(t));
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.canvas.removeEventListener("pointermove", this.onMove);
    this.canvas.removeEventListener("pointerup", this.onUp);
    this.canvas.removeEventListener("pointercancel", this.onCancel);
    this.canvas.removeEventListener("pointerleave", this.onLeave);
    this.junk.forEach((d) => d.dispose());
    Object.values(this.model).forEach((g) => g.dispose());
    this.renderer.dispose();
  }
}
