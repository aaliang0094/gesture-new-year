import * as THREE from 'three';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * 鼠标 / 触屏视角控制：拖拽小幅调整视角、滚轮/双指小幅缩放、双击复位
 */
export class PointerControls {
  constructor(canvas, camera, { target = new THREE.Vector3(0, 5.6, 0), onClick, canClick } = {}) {
    this.canvas = canvas;
    this.camera = camera;
    this.target = target;
    this.onClick = onClick || null;
    this.canClick = canClick || null;
    this.downInfo = null;

    this.baseDistance = 18.5;
    this.minDistance = 8;
    this.maxDistance = 34;
    this.distance = this.baseDistance;
    this.targetDistance = this.baseDistance;

    this.yaw = 0;
    this.pitch = 0.12;
    this.targetYaw = 0;
    this.targetPitch = 0.12;

    // 视角绕湖面中心（原点）旋转：自动环绕 + 拖拽自由旋转，俯仰角限制在避免穿帮的范围
    this.autoRotate = true;
    this.minPitch = 0.0;
    this.maxPitch = 0.26;
    this.dragging = false;
    this.pointers = new Map();
    this.lastPinch = 0;

    this._bind();
    this.update(0);
  }

  _bind() {
    const c = this.canvas;

    this._onDown = (e) => {
      // 只响应鼠标左键 / 触屏，右键等不参与拖拽
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      c.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.dragging = true;
      if (this.pointers.size === 1) {
        this.downInfo = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
      } else if (this.downInfo) {
        this.downInfo.moved = true;
      }
      if (this.pointers.size === 2) this.lastPinch = this._pinchDistance();
    };
    this._onMove = (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (
        this.downInfo &&
        e.pointerId === this.downInfo.id &&
        Math.hypot(e.clientX - this.downInfo.x, e.clientY - this.downInfo.y) > 6
      ) {
        this.downInfo.moved = true;
      }

      if (this.pointers.size === 1) {
        this.targetYaw -= dx * 0.0022;
        this.targetPitch = clamp(this.targetPitch + dy * 0.0016, this.minPitch, this.maxPitch);
      } else if (this.pointers.size === 2) {
        const d = this._pinchDistance();
        if (this.lastPinch > 0) {
          this.targetDistance = clamp(this.targetDistance * (this.lastPinch / d), this.minDistance, this.maxDistance);
        }
        this.lastPinch = d;
      }
    };
    this._onUp = (e) => {
      // 按下到抬起位移很小且时间很短 → 视为点击（触发波纹）
      if (this.downInfo && e.pointerId === this.downInfo.id) {
        const isClick =
          e.type === 'pointerup' && !this.downInfo.moved && performance.now() - this.downInfo.t < 400;
        this.downInfo = null;
        // 长按蓄力中松手由 ChargeFireworks 负责发射，不再触发普通点击
        if (isClick && (this.canClick?.() ?? true)) this.onClick?.(e.clientX, e.clientY);
      }
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.lastPinch = 0;
      if (this.pointers.size === 0) this.dragging = false;
    };
    this._onWheel = (e) => {
      e.preventDefault();
      this.targetDistance = clamp(this.targetDistance * Math.exp(e.deltaY * 0.001), this.minDistance, this.maxDistance);
    };
    this._onDblClick = () => this.reset();
    // 窗口失焦 / 右键菜单 / 漏掉 pointerup 时清空按下状态，避免拖拽状态卡住导致自动环绕停住
    this._onCancelAll = () => {
      this.pointers.clear();
      this.downInfo = null;
      this.dragging = false;
    };
    this._onContextMenu = (e) => {
      e.preventDefault?.();
      this._onCancelAll();
    };

    c.addEventListener('pointerdown', this._onDown);
    c.addEventListener('pointermove', this._onMove);
    c.addEventListener('pointerup', this._onUp);
    c.addEventListener('pointercancel', this._onUp);
    c.addEventListener('wheel', this._onWheel, { passive: false });
    c.addEventListener('dblclick', this._onDblClick);
    window.addEventListener('blur', this._onCancelAll);
    c.addEventListener('contextmenu', this._onContextMenu);
  }

  _pinchDistance() {
    const pts = [...this.pointers.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  /** 竖屏窄屏时拉远相机，保证年份雕塑都在画面内 */
  setAspect(aspect) {
    const factor = Math.max(1, 0.62 / aspect);
    this.baseDistance = 18.5 * factor;
    // 照片背景固定：只允许很小的推拉范围
    this.minDistance = this.baseDistance * 0.92;
    this.maxDistance = this.baseDistance * 1.08;
    if (!this._initialized) {
      this.distance = this.targetDistance = this.baseDistance;
      this._initialized = true;
    } else {
      this.targetDistance = clamp(this.targetDistance, this.minDistance, this.maxDistance);
    }
  }

  reset() {
    this.targetYaw = 0;
    this.targetPitch = 0.12;
    this.targetDistance = this.baseDistance;
  }

  update(dt) {
    if (this.dragging && this.pointers.size === 0) this.dragging = false;
    // 自动环绕按真实时间推进（不受帧率 / dt 上限影响，低帧率设备上也保持同样转速）
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    const realDt = this._lastTick ? Math.min(0.5, (now - this._lastTick) / 1000) : dt;
    this._lastTick = now;
    if (this.autoRotate && !this.dragging) {
      this.targetYaw += realDt * 0.05;
    }
    const k = dt > 0 ? 1 - Math.exp(-dt * 6) : 1;
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;
    this.distance += (this.targetDistance - this.distance) * k;

    const cp = Math.cos(this.pitch);
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * cp * this.distance,
      this.target.y + Math.sin(this.pitch) * this.distance,
      this.target.z + Math.cos(this.yaw) * cp * this.distance
    );
    this.camera.lookAt(this.target);
  }

  dispose() {
    const c = this.canvas;
    c.removeEventListener('pointerdown', this._onDown);
    c.removeEventListener('pointermove', this._onMove);
    c.removeEventListener('pointerup', this._onUp);
    c.removeEventListener('pointercancel', this._onUp);
    c.removeEventListener('wheel', this._onWheel);
    c.removeEventListener('dblclick', this._onDblClick);
    window.removeEventListener('blur', this._onCancelAll);
    c.removeEventListener('contextmenu', this._onContextMenu);
  }
}
