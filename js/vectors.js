(() => {
  const { getTheme, setupHiDPI, drawGrid, drawArrow, drawRightAngle, drawHandle, bindDragHandles } = window.RenderLab;

  const canvas = document.querySelector('#vecCanvas');
  const out = document.querySelector('#vecOut');
  const btnDot = document.querySelector('#btnModeDot');
  const btnCross = document.querySelector('#btnModeCross');

  let mode = 'dot';
  let state = { activeId: null, hoveredId: null };
  let u = { x: 2.1, y: 1.5 };
  let v = { x: 2.7, y: 0.2 };
  const scale = 64;

  function getMetrics() {
    const { ctx, width, height } = setupHiDPI(canvas);
    const origin = { x: width * 0.38, y: height * 0.62 };
    const toCanvas = (p) => ({ x: origin.x + p.x * scale, y: origin.y - p.y * scale });
    const toWorld = (pt) => ({
      x: Math.round(((pt.x - origin.x) / scale) * 20) / 20,
      y: Math.round(((origin.y - pt.y) / scale) * 20) / 20
    });
    return { ctx, width, height, origin, toCanvas, toWorld };
  }

  function render() {
    const t = getTheme();
    const { ctx, width, height, origin, toCanvas } = getMetrics();
    drawGrid(ctx, width, height, origin, scale);

    const cu = toCanvas(u);
    const cv = toCanvas(v);

    const dotVal = u.x * v.x + u.y * v.y;
    const lenU = Math.hypot(u.x, u.y);
    const lenV = Math.hypot(v.x, v.y);
    const crossZ = u.x * v.y - u.y * v.x;

    if (mode === 'cross') {
      const cuv = toCanvas({ x: u.x + v.x, y: u.y + v.y });
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(cu.x, cu.y);
      ctx.lineTo(cuv.x, cuv.y);
      ctx.lineTo(cv.x, cv.y);
      ctx.closePath();
      ctx.fillStyle = crossZ >= 0 ? 'rgba(5, 150, 105, 0.14)' : 'rgba(225, 29, 72, 0.14)';
      ctx.fill();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = crossZ >= 0 ? t.emerald : t.coral;
      ctx.stroke();
      ctx.restore();

      const mid = toCanvas({ x: (u.x + v.x) * 0.5, y: (u.y + v.y) * 0.5 });
      ctx.save();
      ctx.fillStyle = crossZ >= 0 ? t.emerald : t.coral;
      ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
      ctx.fillText(`面积 = ${Math.abs(crossZ).toFixed(2)} (${crossZ >= 0 ? 'u→v 逆时针' : 'u→v 顺时针'})`, mid.x - 56, mid.y);
      ctx.restore();
    } else if (lenV > 1e-4) {
      const k = dotVal / (lenV * lenV);
      const proj = { x: k * v.x, y: k * v.y };
      const cp = toCanvas(proj);

      ctx.save();
      ctx.strokeStyle = t.axis;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(origin.x - v.x * 40, origin.y + v.y * 40);
      ctx.lineTo(origin.x + v.x * 80, origin.y - v.y * 80);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = t.muted;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cu.x, cu.y);
      ctx.lineTo(cp.x, cp.y);
      ctx.stroke();
      ctx.restore();

      drawRightAngle(ctx, cp, { x: cu.x - cp.x, y: cu.y - cp.y }, { x: origin.x - cp.x, y: origin.y - cp.y }, 9, t.emerald);
      drawArrow(ctx, origin, cp, t.emerald, { lineWidth: 3, glow: !t.isLight });

      ctx.save();
      ctx.fillStyle = t.emerald;
      ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
      ctx.fillText(`有向投影 = ${(dotVal / lenV).toFixed(2)}`, (origin.x + cp.x) * 0.5 - 32, (origin.y + cp.y) * 0.5 + 18);
      ctx.restore();
    }

    if (lenU > 0.2 && lenV > 0.2) {
      const a1 = Math.atan2(-u.y, u.x);
      const a2 = Math.atan2(-v.y, v.x);
      let diff = a2 - a1;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      ctx.save();
      ctx.strokeStyle = t.violet;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, 26, a1, a1 + diff, diff < 0);
      ctx.stroke();
      ctx.restore();
    }

    drawArrow(ctx, origin, cu, t.cyan, { lineWidth: 2.6, glow: !t.isLight });
    drawArrow(ctx, origin, cv, t.coral, { lineWidth: 2.6, glow: !t.isLight });

    drawHandle(ctx, cu, t.cyan, `u(${u.x.toFixed(1)},${u.y.toFixed(1)})`, {
      hovered: state.hoveredId === 'u',
      active: state.activeId === 'u'
    });
    drawHandle(ctx, cv, t.coral, `v(${v.x.toFixed(1)},${v.y.toFixed(1)})`, {
      hovered: state.hoveredId === 'v',
      active: state.activeId === 'v'
    });

    const cosTheta = lenU > 1e-4 && lenV > 1e-4 ? Math.max(-1, Math.min(1, dotVal / (lenU * lenV))) : 1;
    const deg = (Math.acos(cosTheta) * 180) / Math.PI;
    out.textContent = mode === 'dot'
      ? `u·v = ${dotVal.toFixed(2)} | cos θ = ${cosTheta.toFixed(2)}\n|u| = ${lenU.toFixed(2)}, |v| = ${lenV.toFixed(2)}\n夹角 θ = ${deg.toFixed(1)}°`
      : `u₁v₂ - u₂v₁ = ${crossZ.toFixed(2)}\n|u||v|sin θ = ${(lenU * lenV * Math.sin((deg * Math.PI) / 180)).toFixed(2)}\n夹角 θ = ${deg.toFixed(1)}°`;
  }

  bindDragHandles(
    canvas,
    () => {
      const { toCanvas } = getMetrics();
      return [{ id: 'u', ...toCanvas(u) }, { id: 'v', ...toCanvas(v) }];
    },
    (id, pos) => {
      const { toWorld } = getMetrics();
      if (id === 'u') u = toWorld(pos);
      if (id === 'v') v = toWorld(pos);
      render();
    },
    (nextState) => { state = nextState; render(); }
  );

  document.querySelectorAll('[data-vec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [ux, uy, vx, vy] = btn.dataset.vec.split(',').map(Number);
      u = { x: ux, y: uy };
      v = { x: vx, y: vy };
      render();
    });
  });

  function setVecMode(next) {
    mode = next;
    if (btnDot && btnCross) {
      btnDot.classList.toggle('active', next === 'dot');
      btnCross.classList.toggle('active', next === 'cross');
    }
    render();
  }

  btnDot?.addEventListener('click', () => setVecMode('dot'));
  btnCross?.addEventListener('click', () => setVecMode('cross'));
  window.addEventListener('resize', render);
  window.addEventListener('themechange', render);
  render();

  // ---- 3D 左手系 / 右手系可视化（正交水平旋转，杜绝歪斜） ----
  const handCanvas = document.querySelector('#handCanvas');
  const handOut = document.querySelector('#handOut');
  const btnLeft = document.querySelector('#btnLeftHand');
  const btnRight = document.querySelector('#btnRightHand');

  if (handCanvas) {
    let isLeftHanded = true;
    let rotY = 0.56;
    const rotX = 0.30; // 从斜上方俯视：远处(+z1)在屏幕偏上方(+y2)
    let draggingHand = false;
    let lastPt = null;

    function project3D(p, w, h) {
      // p.z > 0 在左手系中表示深入屏幕内部(+z_in)，在右手系中表示朝屏幕外(-z_in)
      const zIn = isLeftHanded ? p.z : -p.z;
      const cy = Math.cos(rotY), sy = Math.sin(rotY);
      const x1 = p.x * cy - zIn * sy;
      const z1 = p.x * sy + zIn * cy;

      const cx = Math.cos(rotX), sx = Math.sin(rotX);
      const y2 = p.y * cx + z1 * sx;
      const z2 = -p.y * sx + z1 * cx;

      const f = Math.min(w, h) * 0.135;
      return { x: w * 0.5 + x1 * f, y: h * 0.55 - y2 * f, depth: z2 };
    }

    function renderHand() {
      const t = getTheme();
      const { ctx, width, height } = setupHiDPI(handCanvas);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = t.bg;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = t.grid;
      ctx.lineWidth = 1;
      for (let i = -2; i <= 2; i += 0.5) {
        const a1 = project3D({ x: i, y: 0, z: -2 }, width, height);
        const a2 = project3D({ x: i, y: 0, z: 2 }, width, height);
        ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.lineTo(a2.x, a2.y); ctx.stroke();

        const b1 = project3D({ x: -2, y: 0, z: i }, width, height);
        const b2 = project3D({ x: 2, y: 0, z: i }, width, height);
        ctx.beginPath(); ctx.moveTo(b1.x, b1.y); ctx.lineTo(b2.x, b2.y); ctx.stroke();
      }

      const o = project3D({ x: 0, y: 0, z: 0 }, width, height);
      const axes = [
        { p: { x: 1.85, y: 0, z: 0 }, color: t.coral, label: '+X (右)' },
        { p: { x: 0, y: 1.85, z: 0 }, color: t.emerald, label: '+Y (上)' },
        { p: { x: 0, y: 0, z: 1.85 }, color: t.cyan, label: isLeftHanded ? '+Z (朝内/前)' : '+Z (朝外)' }
      ].map((a) => ({ ...a, pt: project3D(a.p, width, height) }))
       .sort((a, b) => b.pt.depth - a.pt.depth);

      ctx.save();
      ctx.strokeStyle = t.violet;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      for (let k = 0; k <= 16; k++) {
        const ang = (k / 16) * (Math.PI * 0.5);
        const rp = project3D({ x: Math.cos(ang) * 0.85, y: Math.sin(ang) * 0.85, z: 0 }, width, height);
        if (k === 0) ctx.moveTo(rp.x, rp.y);
        else ctx.lineTo(rp.x, rp.y);
      }
      ctx.stroke();
      ctx.restore();

      axes.forEach(({ pt, color, label }) => {
        drawArrow(ctx, o, pt, color, { lineWidth: 2.8, glow: !t.isLight });
        ctx.save();
        ctx.fillStyle = color;
        ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
        ctx.fillText(label, pt.x + 8, pt.y - 6);
        ctx.restore();
      });

      ctx.fillStyle = t.ink;
      ctx.beginPath();
      ctx.arc(o.x, o.y, 4, 0, Math.PI * 2);
      ctx.fill();

      handOut.textContent = isLeftHanded
        ? '左手系：+X 右，+Y 上，+Z 朝屏幕内\n命名 (右,上,前) 下：上(+Y) × 前(+Z) = 右(+X)'
        : '右手系：+X 右，+Y 上，+Z 朝屏幕外\n右手螺旋下：右(+X) × 上(+Y) = +Z(朝外)';
    }

    function setHand(left) {
      isLeftHanded = left;
      btnLeft?.classList.toggle('active', left);
      btnRight?.classList.toggle('active-coral', !left);
      renderHand();
    }

    btnLeft?.addEventListener('click', () => setHand(true));
    btnRight?.addEventListener('click', () => setHand(false));

    handCanvas.style.cursor = 'grab';
    handCanvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      window.getSelection?.()?.removeAllRanges();
      document.body.classList.add('canvas-dragging');
      draggingHand = true;
      lastPt = { x: e.clientX, y: e.clientY };
      handCanvas.setPointerCapture(e.pointerId);
      handCanvas.style.cursor = 'grabbing';
    });
    handCanvas.addEventListener('pointermove', (e) => {
      if (!draggingHand || !lastPt) return;
      rotY += (e.clientX - lastPt.x) * 0.01;
      lastPt = { x: e.clientX, y: e.clientY };
      renderHand();
    });
    const endHand = () => {
      draggingHand = false;
      document.body.classList.remove('canvas-dragging');
      handCanvas.style.cursor = 'grab';
    };
    handCanvas.addEventListener('pointerup', endHand);
    handCanvas.addEventListener('pointercancel', endHand);
    window.addEventListener('resize', renderHand);
    window.addEventListener('themechange', renderHand);
    renderHand();
  }
})();
