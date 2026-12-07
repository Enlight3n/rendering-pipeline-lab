(() => {
  const { getTheme, setupHiDPI, drawGrid, drawArrow, drawRightAngle, drawHandle, bindDragHandles } = window.RenderLab;

  const canvas = document.querySelector('#canvas');
  const inputs = ['a', 'b', 'c', 'd'].map((id) => document.querySelector('#' + id));
  const btnToggleNormal = document.querySelector('#btnToggleNormal');
  const out = document.querySelector('#out');

  const scale = 86;
  let showNormal = true;
  let state = { activeId: null, hoveredId: null };

  function getMatrix() {
    return inputs.map((el) => {
      const val = parseFloat(el.value);
      return Number.isFinite(val) ? val : 0;
    });
  }

  function getMetrics() {
    const { ctx, width, height } = setupHiDPI(canvas);
    const origin = { x: width * 0.46, y: height * 0.56 };
    const toCanvas = (p) => ({ x: origin.x + p.x * scale, y: origin.y - p.y * scale });
    const toWorld = (pt) => ({
      x: Math.round(((pt.x - origin.x) / scale) * 20) / 20,
      y: Math.round(((origin.y - pt.y) / scale) * 20) / 20
    });
    return { ctx, width, height, origin, toCanvas, toWorld };
  }

  function drawPoly(ctx, points, strokeColor, fillColor) {
    ctx.save();
    ctx.beginPath();
    points.forEach((p, idx) => (idx ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    if (fillColor) {
      ctx.fillStyle = fillColor;
      ctx.fill();
    }
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  function angleBetweenDeg(u, v) {
    const lu = Math.hypot(u.x, u.y);
    const lv = Math.hypot(v.x, v.y);
    if (lu < 1e-5 || lv < 1e-5) return 0;
    const c = Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y) / (lu * lv)));
    return (Math.acos(c) * 180) / Math.PI;
  }

  function render() {
    const t = getTheme();
    const { ctx, width, height, origin, toCanvas } = getMetrics();
    const m = getMatrix();
    const transform = (v) => ({ x: m[0] * v.x + m[1] * v.y, y: m[2] * v.x + m[3] * v.y });

    drawGrid(ctx, width, height, origin, scale);

    const unit = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    drawPoly(ctx, unit.map(toCanvas), 'rgba(56, 189, 248, 0.4)', 'rgba(56, 189, 248, 0.06)');
    drawPoly(ctx, unit.map((q) => toCanvas(transform(q))), 'rgba(225, 29, 72, 0.65)', 'rgba(225, 29, 72, 0.1)');

    drawArrow(ctx, origin, toCanvas({ x: 1, y: 0 }), t.cyan, { lineWidth: 2 });
    drawArrow(ctx, origin, toCanvas({ x: 0, y: 1 }), t.cyan, { lineWidth: 2 });

    const ae1 = toCanvas(transform({ x: 1, y: 0 }));
    const ae2 = toCanvas(transform({ x: 0, y: 1 }));
    drawArrow(ctx, origin, ae1, t.coral, { lineWidth: 2.8, glow: !t.isLight });
    drawArrow(ctx, origin, ae2, t.coral, { lineWidth: 2.8, glow: !t.isLight });

    const det = m[0] * m[3] - m[1] * m[2];
    let normalLine = '';

    if (showNormal) {
      const anchor = transform({ x: 0.5, y: 0.5 });
      const ca = toCanvas(anchor);
      const tangent = transform({ x: 0.72, y: 0.72 });
      const cTan = toCanvas({ x: anchor.x + tangent.x, y: anchor.y + tangent.y });
      drawArrow(ctx, ca, cTan, t.muted, { lineWidth: 2 });

      const wrongN = transform({ x: -0.62, y: 0.62 });
      const cWrong = toCanvas({ x: anchor.x + wrongN.x, y: anchor.y + wrongN.y });
      drawArrow(ctx, ca, cWrong, t.amber, { lineWidth: 1.9, dashed: true });
      ctx.save();
      ctx.fillStyle = t.amber;
      ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
      ctx.fillText('Mn (错)', cWrong.x + 6, cWrong.y - 4);
      ctx.restore();

      const wrongDeg = angleBetweenDeg(wrongN, tangent);

      if (Math.abs(det) > 1e-4) {
        const invT = [m[3] / det, -m[2] / det, -m[1] / det, m[0] / det];
        const rawN = { x: invT[0] * -1 + invT[1] * 1, y: invT[2] * -1 + invT[3] * 1 };
        const len = Math.hypot(rawN.x, rawN.y) || 1;
        const trueN = { x: (rawN.x / len) * 0.85, y: (rawN.y / len) * 0.85 };
        const cTrue = toCanvas({ x: anchor.x + trueN.x, y: anchor.y + trueN.y });
        drawArrow(ctx, ca, cTrue, t.emerald, { lineWidth: 2.6, glow: !t.isLight });
        drawRightAngle(ctx, ca, { x: cTan.x - ca.x, y: cTan.y - ca.y }, { x: cTrue.x - ca.x, y: cTrue.y - ca.y }, 9, t.emerald);
        ctx.save();
        ctx.fillStyle = t.emerald;
        ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
        ctx.fillText('(M⁻¹)ᵀn', cTrue.x + 6, cTrue.y - 6);
        ctx.restore();
        normalLine = `\n∠(Mn, 切线) = ${wrongDeg.toFixed(1)}° | ∠((M⁻¹)ᵀn, 切线) = 90.0°`;
      } else {
        normalLine = '\ndet(A)=0：矩阵退化不可逆';
      }
    }

    drawHandle(ctx, ae1, t.coral, 'Ae₁', { hovered: state.hoveredId === 'e1', active: state.activeId === 'e1' });
    drawHandle(ctx, ae2, t.coral, 'Ae₂', { hovered: state.hoveredId === 'e2', active: state.activeId === 'e2' });

    out.textContent =
      `Ae₁ = (${m[0].toFixed(2)}, ${m[2].toFixed(2)}) | Ae₂ = (${m[1].toFixed(2)}, ${m[3].toFixed(2)})\n` +
      `有向面积 det(A) = ${det.toFixed(2)}` +
      normalLine;
  }

  bindDragHandles(
    canvas,
    () => {
      const m = getMatrix();
      const { toCanvas } = getMetrics();
      return [{ id: 'e1', ...toCanvas({ x: m[0], y: m[2] }) }, { id: 'e2', ...toCanvas({ x: m[1], y: m[3] }) }];
    },
    (id, pos) => {
      const w = getMetrics().toWorld(pos);
      if (id === 'e1') { inputs[0].value = w.x.toFixed(2); inputs[2].value = w.y.toFixed(2); }
      else { inputs[1].value = w.x.toFixed(2); inputs[3].value = w.y.toFixed(2); }
      render();
    },
    (nextState) => { state = nextState; render(); }
  );

  document.querySelectorAll('[data-m]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const vals = btn.dataset.m.split(',');
      vals.forEach((v, i) => (inputs[i].value = v));
      render();
    });
  });

  btnToggleNormal?.addEventListener('click', () => {
    showNormal = !showNormal;
    btnToggleNormal.textContent = showNormal ? '法线对比：开启' : '法线对比：关闭';
    btnToggleNormal.classList.toggle('active', showNormal);
    render();
  });

  inputs.forEach((el) => el.addEventListener('input', render));
  window.addEventListener('resize', render);
  window.addEventListener('themechange', render);
  render();
})();
