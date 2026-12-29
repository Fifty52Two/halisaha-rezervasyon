import { BufferAttribute, BufferGeometry } from "three";

/** Futbolcu modelinin parçaları (scripts/langirt_oyuncu.py üretir). */
export type PartName =
  | "shirt"
  | "trim"
  | "skin"
  | "hairA"
  | "hairB"
  | "hairC"
  | "shorts"
  | "socks"
  | "boots"
  | "eyes"
  | "pupils"
  | "brows"
  | "band"
  | "front"
  | "back";
export type PlayerModel = Record<PartName, BufferGeometry>;

interface PartHeader {
  name: PartName;
  verts: number;
  indices: number;
  pos: number;
  nor: number;
  ao: number;
  uv?: number;
  idx: number;
}

export async function loadPlayerModel(signal: AbortSignal): Promise<PlayerModel> {
  const res = await fetch("/langirt-oyuncu.bin", { signal });
  if (!res.ok) throw new Error(`model ${res.status}`);
  const buf = await res.arrayBuffer();
  const headLen = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, headLen))) as PartHeader[];
  const base = 4 + headLen;
  const model = {} as PlayerModel;
  for (const h of head) {
    const g = new BufferGeometry();
    const q = new Int16Array(buf, base + h.pos, h.verts * 3);
    const pos = new Float32Array(h.verts * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = q[i] / 512;
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("normal", new BufferAttribute(new Int8Array(buf, base + h.nor, h.verts * 3), 3, true));
    // Köşeye işlenmiş gölge (AO): renk çarpanı olarak kullanılır.
    const ao = new Uint8Array(buf, base + h.ao, h.verts);
    const color = new Uint8Array(h.verts * 4);
    for (let i = 0; i < h.verts; i++) color.set([ao[i], ao[i], ao[i], 255], i * 4);
    g.setAttribute("color", new BufferAttribute(color, 4, true));
    if (h.uv !== undefined) g.setAttribute("uv", new BufferAttribute(new Uint16Array(buf, base + h.uv, h.verts * 2), 2, true));
    g.setIndex(new BufferAttribute(new Uint16Array(buf, base + h.idx, h.indices), 1));
    g.computeBoundingSphere();
    model[h.name] = g;
  }
  return model;
}
