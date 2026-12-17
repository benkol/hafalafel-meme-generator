// The meme canvas: a thin layer over Fabric that knows about the background image, the caption band,
// text boxes and stickers, and keeps an undo history. The canvas works in image pixels ("logical" size)
// and is zoomed to fit the screen; exports are drawn at full image size.
import { Canvas, FabricImage, FabricObject, Rect, Shadow, Textbox, type TPointerEventInfo } from "fabric";

export type Role = "bg" | "band" | "text" | "sticker";
export type TextStyle = {
  text: string;
  fontFamily: string;
  fontWeight: number;
  baseSize: number;
  autoFit: boolean;
  textAlign: "right" | "center" | "left";
  fill: string;
  stroke: string;
  strokeWidth: number;
  shadow: boolean;
};

// Custom properties stored on objects and kept through undo/redo.
const EXTRA = ["role", "baseSize", "autoFit", "fontLabel", "shadowOn", "selectable", "evented", "hasControls", "lockMovementX", "lockMovementY", "hoverCursor"];
const HEBREW = /[֐-׿]/;
const MAX_HISTORY = 60;

type Meta = { role?: Role; baseSize?: number; autoFit?: boolean; shadowOn?: boolean; fontLabel?: string };
type Obj = FabricObject & Meta;
export type TextObj = Textbox & Meta;

FabricObject.ownDefaults.originX = "center";
FabricObject.ownDefaults.originY = "center";
FabricObject.ownDefaults.cornerStyle = "circle";
FabricObject.ownDefaults.cornerSize = 14;
FabricObject.ownDefaults.touchCornerSize = 32;
FabricObject.ownDefaults.transparentCorners = false;
FabricObject.ownDefaults.cornerColor = "#ffffff";
FabricObject.ownDefaults.cornerStrokeColor = "#d87c29";
FabricObject.ownDefaults.borderColor = "#d87c29";
FabricObject.ownDefaults.borderScaleFactor = 2;
FabricObject.ownDefaults.padding = 6;

export type Band = { on: boolean; height: number; color: string };

export class MemeCanvas {
  readonly fc: Canvas;
  /** Image size in pixels, without the band. */
  imgW = 0;
  imgH = 0;
  band: Band = { on: false, height: 0, color: "#ffffff" };
  zoom = 1;
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private restoring = false;
  private guides = { v: false, h: false };
  onChange: () => void = () => {};

  constructor(el: HTMLCanvasElement) {
    this.fc = new Canvas(el, {
      preserveObjectStacking: true,
      selection: false,
      backgroundColor: "#ffffff",
      enableRetinaScaling: true,
      allowTouchScrolling: false,
    });
    const changed = () => !this.restoring && this.onChange();
    this.fc.on("selection:created", changed);
    this.fc.on("selection:updated", changed);
    this.fc.on("selection:cleared", changed);
    this.fc.on("object:modified", (e) => {
      const t = e.target as Obj;
      // Resizing a text box from the side handles changes its width; scaling it from a corner changes the size.
      if (t instanceof Textbox && (t.scaleX !== 1 || t.scaleY !== 1)) {
        const tb = t as TextObj;
        const k = tb.scaleX ?? 1;
        tb.set({ width: tb.width * k, baseSize: Math.round((tb.baseSize ?? tb.fontSize) * k), scaleX: 1, scaleY: 1 });
        this.fit(tb);
      }
      this.guides = { v: false, h: false };
      this.commit();
    });
    this.fc.on("object:resizing", (e) => this.fit(e.target as TextObj));
    this.fc.on("text:changed", (e) => {
      this.applyDirection(e.target as TextObj);
      this.fit(e.target as TextObj);
      this.onChange();
    });
    this.fc.on("text:editing:exited", () => this.commit());
    this.fc.on("object:moving", (e) => this.snap(e.target as Obj));
    this.fc.on("mouse:up", () => {
      if (this.guides.v || this.guides.h) {
        this.guides = { v: false, h: false };
        this.fc.requestRenderAll();
      }
    });
    this.fc.on("after:render", ({ ctx }) => this.drawGuides(ctx as CanvasRenderingContext2D));
    this.fc.on("mouse:dblclick", (e: TPointerEventInfo) => {
      const t = e.target as Obj | undefined;
      if (t instanceof Textbox && !t.isEditing) {
        t.enterEditing();
        t.selectAll();
      }
    });
  }

  dispose() {
    this.fc.dispose();
  }

  get height() {
    return this.imgH + (this.band.on ? this.band.height : 0);
  }
  private get top() {
    return this.band.on ? this.band.height : 0;
  }
  objects(role?: Role) {
    return (this.fc.getObjects() as Obj[]).filter((o) => !role || o.role === role);
  }
  texts() {
    return this.objects("text") as TextObj[];
  }
  active() {
    return this.fc.getActiveObject() as Obj | undefined;
  }

  // ----- background -----

  /** Load a new background image. Existing text and stickers keep their relative positions. */
  async setBackground(url: string, crossOrigin = true) {
    const img = await FabricImage.fromURL(url, crossOrigin ? { crossOrigin: "anonymous" } : {});
    const w = img.width, h = img.height;
    const old = this.objects("bg")[0];
    const k = this.imgW ? w / this.imgW : 1;
    const ky = this.imgH ? h / this.imgH : 1;
    if (old) this.fc.remove(old);
    img.set({ role: "bg", originX: "left", originY: "top", left: 0, top: this.top, selectable: false, evented: false, hoverCursor: "default" } as Partial<Obj>);
    this.fc.insertAt(0, img);
    if (this.imgW) {
      const top = this.top;
      for (const o of this.objects()) {
        if (o.role === "text" || o.role === "sticker") {
          o.set({ left: o.left * k, top: top + (o.top - top) * ky });
          if (o.role === "sticker") o.set({ scaleX: o.scaleX * k, scaleY: o.scaleY * k });
          else {
            const t = o as TextObj;
            t.set({ width: t.width * k, baseSize: Math.round((t.baseSize ?? t.fontSize) * k), strokeWidth: t.strokeWidth * k });
            this.fit(t);
          }
        }
      }
      if (this.band.on) this.band.height = Math.round(this.band.height * k);
    }
    this.imgW = w;
    this.imgH = h;
    this.layoutBand();
  }

  // ----- caption band ("dank" layout) -----

  setBand(next: Partial<Band>, soon = false) {
    const was = this.band.on;
    const prevH = was ? this.band.height : 0;
    this.band = { ...this.band, ...next };
    if (this.band.on && !this.band.height) this.band.height = Math.round(this.imgH * 0.25);
    const nowH = this.band.on ? this.band.height : 0;
    const dy = nowH - prevH;
    // Things in the band stay centred in it; things on the image move with the image.
    for (const o of this.objects())
      if (o.role === "text" || o.role === "sticker") o.set({ top: o.top + (o.top < prevH ? dy / 2 : dy) });
    for (const t of this.texts()) if (t.top < nowH) this.fit(t);
    this.layoutBand();
    if (this.band.on && !was) {
      // Turn the first text line into a caption, like a tweet above the image.
      const t = this.texts().sort((a, b) => a.top - b.top)[0];
      if (t) {
        t.set({ fill: "#000000", strokeWidth: 0, shadowOn: false, shadow: null, textAlign: "right", autoFit: true, top: nowH / 2, left: this.imgW / 2, width: this.imgW * 0.92 });
        this.fit(t);
      }
    }
    if (soon) this.commitSoon();
    else this.commit();
  }

  private layoutBand() {
    let band = this.objects("band")[0];
    if (this.band.on) {
      if (!band) {
        band = new Rect({ role: "band", originX: "left", originY: "top", left: 0, top: 0, selectable: false, evented: false, strokeWidth: 0 } as Partial<Obj>) as Obj;
        this.fc.insertAt(1, band);
      }
      band.set({ width: this.imgW, height: this.band.height, fill: this.band.color });
    } else if (band) this.fc.remove(band);
    const bg = this.objects("bg")[0];
    bg?.set({ top: this.top });
    bg?.setCoords();
    this.resize();
  }

  // ----- sizing -----

  private box = { w: 0, h: 0 };
  /** Fit the canvas into a box on screen (CSS pixels). */
  resize(w = this.box.w, h = this.box.h) {
    this.box = { w, h };
    if (!this.imgW || !w || !h) return;
    this.zoom = Math.min(w / this.imgW, h / this.height);
    this.fc.setDimensions({ width: Math.round(this.imgW * this.zoom), height: Math.round(this.height * this.zoom) });
    this.fc.setZoom(this.zoom);
    for (const o of this.objects()) o.setCoords();
    this.fc.requestRenderAll();
  }

  // ----- text -----

  defaultSize() {
    return Math.max(16, Math.round(Math.min(this.imgW, this.imgH * 1.4) / 9));
  }

  addText(style: Partial<TextStyle> & { fontLabel?: string }, where: "top" | "bottom" | "center" = "center", select = true) {
    const size = style.baseSize ?? this.defaultSize();
    const t = new Textbox(style.text ?? "", {
      role: "text",
      left: this.imgW / 2,
      top: 0,
      width: this.imgW * 0.92,
      fontFamily: style.fontFamily ?? "Heebo",
      fontWeight: style.fontWeight ?? 700,
      fontSize: size,
      baseSize: size,
      autoFit: style.autoFit ?? true,
      fontLabel: style.fontLabel,
      textAlign: style.textAlign ?? "center",
      fill: style.fill ?? "#ffffff",
      stroke: style.stroke ?? "#000000",
      strokeWidth: style.strokeWidth ?? Math.max(1, Math.round(size * 0.08)),
      strokeLineJoin: "round",
      paintFirst: "stroke",
      lineHeight: 1.05,
      splitByGrapheme: false,
      lockScalingFlip: true,
      shadowOn: style.shadow ?? false,
      editingBorderColor: "#d87c29",
      cursorColor: "#d87c29",
    } as Partial<TextObj>) as TextObj;
    t.setControlsVisibility({ mt: false, mb: false });
    if (style.shadow) t.set({ shadow: this.makeShadow(t) });
    this.applyDirection(t);
    this.fit(t);
    const pad = this.imgH * 0.04;
    const top = where === "top" ? this.top + pad + t.height / 2 : where === "bottom" ? this.height - pad - t.height / 2 : this.top + this.imgH / 2;
    t.set({ top });
    this.fc.add(t);
    if (select) this.fc.setActiveObject(t);
    this.commit();
    return t;
  }

  updateText(t: TextObj, patch: Partial<TextStyle> & { fontLabel?: string }, commit = true) {
    const { shadow, ...rest } = patch;
    // Measure before changing anything: setting text or size re-measures the box right away.
    const before = t.getBoundingRect();
    t.set(rest as Partial<TextObj>);
    if (shadow !== undefined) t.set({ shadowOn: shadow });
    t.set({ shadow: t.shadowOn ? this.makeShadow(t) : null });
    if (patch.text !== undefined) this.applyDirection(t);
    // The height can change when the size or text changes; keep the box's top or bottom edge in place
    // depending on which half of the image it sits in, so top text grows down and bottom text grows up.
    const anchorBottom = t.top > this.top + this.imgH / 2;
    this.fit(t);
    t.setCoords();
    const after = t.getBoundingRect();
    if (anchorBottom) t.set({ top: t.top + (before.top + before.height - (after.top + after.height)) });
    else t.set({ top: t.top + (before.top - after.top) });
    t.setCoords();
    this.fc.requestRenderAll();
    if (commit) this.commit();
    else this.onChange();
  }

  private makeShadow(t: TextObj) {
    const s = t.fontSize;
    return new Shadow({ color: "rgba(0,0,0,0.65)", blur: Math.max(2, s * 0.12), offsetX: s * 0.03, offsetY: s * 0.04 });
  }

  private applyDirection(t: TextObj) {
    t.set({ direction: HEBREW.test(t.text) ? "rtl" : "ltr" });
  }

  /** Auto-fit: the largest size up to the chosen size where no word is cut and the box stays within the image area. */
  fit(t: TextObj | undefined) {
    if (!(t instanceof Textbox)) return;
    const base = t.baseSize ?? t.fontSize;
    if (!t.autoFit) {
      if (t.fontSize !== base) t.set({ fontSize: base });
      t.initDimensions();
      return;
    }
    const inBand = this.band.on && t.top < this.band.height;
    const maxH = inBand ? this.band.height * 0.9 : this.imgH * 0.38;
    const fits = (s: number) => {
      t.set({ fontSize: s });
      t.initDimensions();
      return t.dynamicMinWidth <= t.width + 0.5 && t.height <= maxH;
    };
    if (fits(base)) return;
    let lo = 6, hi = base;
    while (hi - lo > 0.5) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    fits(Math.floor(lo));
  }

  // ----- stickers -----

  async addSticker(url: string, crossOrigin = true) {
    const img = await FabricImage.fromURL(url, crossOrigin ? { crossOrigin: "anonymous" } : {});
    const target = Math.min(this.imgW, this.imgH) * 0.35;
    const k = target / Math.max(img.width, img.height);
    img.set({ role: "sticker", left: this.imgW / 2, top: this.top + this.imgH / 2, scaleX: k, scaleY: k, lockScalingFlip: true } as Partial<Obj>);
    img.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false });
    this.fc.add(img);
    this.fc.setActiveObject(img);
    this.commit();
    return img;
  }

  // ----- arrange / delete -----

  remove(o = this.active()) {
    if (!o || o.role === "bg" || o.role === "band") return;
    this.fc.remove(o);
    this.fc.discardActiveObject();
    this.fc.requestRenderAll();
    this.commit();
  }

  bringForward(o = this.active()) {
    if (!o) return;
    this.fc.bringObjectForward(o);
    this.commit();
  }
  sendBackward(o = this.active()) {
    if (!o) return;
    const i = this.fc.getObjects().indexOf(o);
    const floor = this.objects().filter((x) => x.role === "bg" || x.role === "band").length;
    if (i > floor) this.fc.sendObjectBackwards(o);
    this.commit();
  }

  nudge(dx: number, dy: number) {
    const o = this.active();
    if (!o || (o as TextObj).isEditing) return false;
    o.set({ left: o.left + dx, top: o.top + dy });
    o.setCoords();
    this.fc.requestRenderAll();
    this.commitSoon();
    return true;
  }

  // ----- snapping guides -----

  private snap(o: Obj) {
    const t = 8 / this.zoom;
    const cx = this.imgW / 2, cy = this.top + this.imgH / 2;
    const c = o.getCenterPoint();
    this.guides.v = Math.abs(c.x - cx) < t;
    this.guides.h = o.role === "sticker" && Math.abs(c.y - cy) < t;
    if (this.guides.v) o.set({ left: o.left + (cx - c.x) });
    if (this.guides.h) o.set({ top: o.top + (cy - c.y) });
  }

  private drawGuides(ctx: CanvasRenderingContext2D) {
    if (ctx !== this.fc.getContext() || (!this.guides.v && !this.guides.h)) return;
    const z = this.zoom * (this.fc.getRetinaScaling?.() ?? 1);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = "#ff2d95";
    ctx.lineWidth = 1 * (this.fc.getRetinaScaling?.() ?? 1);
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    if (this.guides.v) {
      const x = (this.imgW / 2) * z;
      ctx.moveTo(x, this.top * z);
      ctx.lineTo(x, this.height * z);
    }
    if (this.guides.h) {
      const y = (this.top + this.imgH / 2) * z;
      ctx.moveTo(0, y);
      ctx.lineTo(this.imgW * z, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // ----- history -----

  /** The whole visible state as a string; equal strings mean the same meme. */
  stateKey() {
    return this.snapshot();
  }

  private snapshot() {
    return JSON.stringify({ band: this.band, imgW: this.imgW, imgH: this.imgH, fc: this.fc.toObject(EXTRA) });
  }

  private commitTimer = 0;
  /** Record the current state for undo. */
  commit() {
    clearTimeout(this.commitTimer);
    if (this.restoring) return;
    const s = this.snapshot();
    if (this.undoStack[this.undoStack.length - 1] !== s) {
      this.undoStack.push(s);
      if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
      this.redoStack = [];
    }
    this.onChange();
  }
  /** Record after a pause: for sliders, typing and nudging. */
  commitSoon(ms = 450) {
    clearTimeout(this.commitTimer);
    this.commitTimer = window.setTimeout(() => this.commit(), ms);
    this.onChange();
  }
  resetHistory() {
    this.undoStack = [this.snapshot()];
    this.redoStack = [];
    this.onChange();
  }
  canUndo() {
    return this.undoStack.length > 1;
  }
  canRedo() {
    return this.redoStack.length > 0;
  }
  async undo() {
    if (!this.canUndo()) return;
    this.flushPending();
    this.redoStack.push(this.undoStack.pop()!);
    await this.restore(this.undoStack[this.undoStack.length - 1]);
  }
  async redo() {
    const s = this.redoStack.pop();
    if (!s) return;
    this.undoStack.push(s);
    await this.restore(s);
  }
  private flushPending() {
    if (this.commitTimer) {
      clearTimeout(this.commitTimer);
      this.commitTimer = 0;
      const s = this.snapshot();
      if (this.undoStack[this.undoStack.length - 1] !== s) this.undoStack.push(s);
    }
  }
  private async restore(s: string) {
    this.restoring = true;
    try {
      const st = JSON.parse(s);
      this.band = st.band;
      this.imgW = st.imgW;
      this.imgH = st.imgH;
      this.fc.discardActiveObject();
      await this.fc.loadFromJSON(st.fc);
      for (const o of this.texts()) o.setControlsVisibility({ mt: false, mb: false });
      for (const o of this.objects("sticker")) o.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false });
      this.resize();
    } finally {
      this.restoring = false;
    }
    this.onChange();
  }

  // ----- export -----

  async toBlob(type: "image/jpeg" | "image/png" = "image/jpeg", quality = 0.92): Promise<Blob> {
    const active = this.fc.getActiveObject() as TextObj | undefined;
    if (active?.isEditing) active.exitEditing();
    this.fc.discardActiveObject();
    this.guides = { v: false, h: false };
    this.fc.renderAll();
    const el = this.fc.toCanvasElement(1 / this.zoom);
    return new Promise((res, rej) => el.toBlob((b) => (b ? res(b) : rej(new Error("export failed"))), type, quality));
  }
}
