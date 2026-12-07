(() => {
  const { getTheme, setupHiDPI } = window.RenderLab;

  const canvas = document.querySelector('#projCanvas');
  const depthCanvas = document.querySelector('#depthCanvas');
  const btnSpaceView = document.querySelector('#btnSpaceView');
  const btnSpaceClip = document.querySelector('#btnSpaceClip');
  const btnSpaceNdc = document.querySelector('#btnSpaceNdc');
  const btnViewOrtho = document.querySelector('#btnViewOrtho');
  const btnViewPersp = document.querySelector('#btnViewPersp');
  const btnFovV = document.querySelector('#btnFovV');
  const btnFovH = document.querySelector('#btnFovH');
  const fovAxisLabel = document.querySelector('#fovAxisLabel');
  const fovEl = document.querySelector('#fov');
  const aspectEl = document.querySelector('#aspect');
  const nearEl = document.querySelector('#near');
  const farEl = document.querySelector('#far');
  const pxEl = document.querySelector('#px');
  const pyEl = document.querySelector('#py');
  const pzEl = document.querySelector('#pz');

  const fovVal = document.querySelector('#fovVal');
  const aspectVal = document.querySelector('#aspectVal');
  const nearVal = document.querySelector('#nearVal');
  const farVal = document.querySelector('#farVal');
  const ptVal = document.querySelector('#ptVal');
  const out = document.querySelector('#projOut');
  const depthOut = document.querySelector('#depthOut');

  let spaceMode = 'view'; // 'view' | 'clip' | 'ndc'
  let fovAxis = 'vertical';
  let isOrtho = true;
  let rotY = -0.62;
  let rotX = 0;
  let dragging = false;
  let lastPt = null;

  function project3D(p, w, h, centerZ) {
    const dx = p.x;
    const dy = p.y;
    const dz = p.z - centerZ;

    const cy = Math.cos(rotY), sy = Math.sin(rotY);
    const x1 = dx * cy - dz * sy;
    const z1 = dx * sy + dz * cy;

    const cx = Math.cos(rotX), sx = Math.sin(rotX);
    const y2 = dy * cx - z1 * sx;
    const z2 = dy * sx + z1 * cx;

    const dist = 10.2;
    const f = isOrtho
      ? Math.min(w, h) * 0.115
      : (Math.min(w, h) * 1.15) / Math.max(1.5, dist + z2);
    return { x: w * 0.5 + x1 * f, y: h * 0.52 - y2 * f };
  }

  function drawQuad(ctx, pts, stroke, fill, lineWidth = 2) {
    ctx.save();
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
    ctx.restore();
  }

  function renderDepthCurve(near, far, pt, A, B) {
    if (!depthCanvas) return;
    const t = getTheme();
    const { ctx, width, height } = setupHiDPI(depthCanvas);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, width, height);

    const padL = 62, padR = 26, padT = 24, padB = 34;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const maxZ = 10.5;
    const toX = (z) => padL + (z / maxZ) * plotW;
    const toY = (ndc) => padT + (1 - ndc) * plotH;

    // 网格
    ctx.strokeStyle = t.grid;
    ctx.lineWidth = 1;
    for (let ndc = 0; ndc <= 1.001; ndc += 0.25) {
      const y = toY(ndc);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(width - padR, y); ctx.stroke();
    }
    for (let z = 0; z <= 10; z += 2) {
      const x = toX(z);
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, height - padB); ctx.stroke();
    }

    // 坐标轴标签
    ctx.fillStyle = t.muted;
    ctx.font = '11px "JetBrains Mono", Consolas, monospace';
    ctx.fillText('z_ndc=1', 6, toY(1) + 4);
    ctx.fillText('0.5', 28, toY(0.5) + 4);
    ctx.fillText('z_ndc=0', 6, toY(0) + 4);
    ctx.fillText('z = zₙ', toX(near) - 18, height - 10);
    ctx.fillText('z_f', toX(far) - 10, height - 10);

    // Near / Far 竖线
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = t.cyan;
    ctx.beginPath(); ctx.moveTo(toX(near), padT); ctx.lineTo(toX(near), height - padB); ctx.stroke();
    ctx.strokeStyle = t.coral;
    ctx.beginPath(); ctx.moveTo(toX(far), padT); ctx.lineTo(toX(far), height - padB); ctx.stroke();
    ctx.restore();

    // 曲线 z_ndc = A + B/z
    ctx.save();
    ctx.strokeStyle = t.cyan;
    if (!t.isLight) {
      ctx.shadowColor = 'rgba(56, 189, 248, 0.45)';
      ctx.shadowBlur = 8;
    }
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) {
      const z = near + ((far - near) * i) / 100;
      const zNdc = A + B / z;
      const x = toX(z), y = toY(zNdc);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    const zNdc = A + B / pt.z;
    if (pt.z >= near && pt.z <= far) {
      const px = toX(pt.z), py = toY(zNdc);
      ctx.fillStyle = t.emerald;
      ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillText(`(${pt.z.toFixed(1)}, ${zNdc.toFixed(3)})`, Math.min(width - 110, px + 8), Math.max(padT + 14, py - 8));
    }

    const midZ = (near + far) * 0.5;
    const midNdc = A + B / midZ;
    if (depthOut) {
      depthOut.textContent =
        `当前点 z=${pt.z.toFixed(1)} → z_ndc=${zNdc.toFixed(3)}\n` +
        `中点 z=${midZ.toFixed(1)} 时，深度已用掉 ${(midNdc * 100).toFixed(1)}%`;
    }
  }

  function render() {
    const t = getTheme();
    const { ctx, width, height } = setupHiDPI(canvas);

    const fov = parseFloat(fovEl.value);
    const aspect = parseFloat(aspectEl?.value || 1.5);
    let near = parseFloat(nearEl.value);
    let far = parseFloat(farEl.value);
    if (near >= far - 0.5) {
      far = near + 0.5;
      farEl.value = far.toFixed(1);
    }

    const pt = {
      x: parseFloat(pxEl.value),
      y: parseFloat(pyEl.value),
      z: parseFloat(pzEl.value)
    };

    fovVal.textContent = fov;
    if (aspectVal) aspectVal.textContent = aspect.toFixed(2);
    nearVal.textContent = near.toFixed(1);
    farVal.textContent = far.toFixed(1);
    ptVal.textContent = `(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}, ${pt.z.toFixed(1)})`;

    let tanHalfV, tanHalfH;
    if (fovAxis === 'vertical') {
      tanHalfV = Math.tan((fov * Math.PI) / 360);
      tanHalfH = tanHalfV * aspect;
    } else {
      tanHalfH = Math.tan((fov * Math.PI) / 360);
      tanHalfV = tanHalfH / aspect;
    }
    const fy = 1 / tanHalfV;
    const fx = 1 / tanHalfH;
    const fovV = (Math.atan(tanHalfV) * 360) / Math.PI;
    const fovH = (Math.atan(tanHalfH) * 360) / Math.PI;
    const centerZ = 4.0;
    const proj = (p) => project3D(p, width, height, centerZ);

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, width, height);

    // 3D 参考地面网格
    ctx.strokeStyle = t.grid;
    ctx.lineWidth = 1;
    for (let i = -4; i <= 4; i += 1) {
      const a1 = proj({ x: i, y: -2.4, z: 0 }), a2 = proj({ x: i, y: -2.4, z: 10 });
      ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.lineTo(a2.x, a2.y); ctx.stroke();
    }
    for (let z = 0; z <= 10; z += 2) {
      const b1 = proj({ x: -4, y: -2.4, z }), b2 = proj({ x: 4, y: -2.4, z });
      ctx.beginPath(); ctx.moveTo(b1.x, b1.y); ctx.lineTo(b2.x, b2.y); ctx.stroke();
    }

    const nh = near * tanHalfV, nw = near * tanHalfH;
    const fh = far * tanHalfV, fw = far * tanHalfH;

    const xClip = fx * pt.x;
    const yClip = fy * pt.y;
    const A = far / (far - near);
    const B = -(far * near) / (far - near);
    const zClip = A * pt.z + B;
    const wClip = pt.z;

    const xNdc = xClip / wClip;
    const yNdc = yClip / wClip;
    const zNdc = zClip / wClip;
    const inside = wClip > 0 && Math.abs(xClip) <= wClip && Math.abs(yClip) <= wClip && zClip >= 0 && zClip <= wClip;
    const ptCol = inside ? t.emerald : t.coral;

    let nCorners, fCorners, eye, drawPt, modeHint;
    if (spaceMode === 'view') {
      nCorners = [
        { x: -nw, y: nh, z: near }, { x: nw, y: nh, z: near },
        { x: nw, y: -nh, z: near }, { x: -nw, y: -nh, z: near }
      ].map(proj);
      fCorners = [
        { x: -fw, y: fh, z: far }, { x: fw, y: fh, z: far },
        { x: fw, y: -fh, z: far }, { x: -fw, y: -fh, z: far }
      ].map(proj);
      eye = proj({ x: 0, y: 0, z: 0 });
      drawPt = proj(pt);
      modeHint = '观察空间 (x,y,z)：外框随 FOV 与 Aspect 变形（长方形截面）';
    } else if (spaceMode === 'clip') {
      // 齐次裁剪空间 (X, Y, W)：边界固定为 X=±W, Y=±W (45° 正方形截面锥)
      const cScale = 0.42;
      const projClip = (p) => project3D({ x: p.x * cScale, y: p.y * cScale, z: p.z * cScale + 1.8 }, width, height, centerZ);
      nCorners = [
        { x: -near, y: near, z: near }, { x: near, y: near, z: near },
        { x: near, y: -near, z: near }, { x: -near, y: -near, z: near }
      ].map(projClip);
      fCorners = [
        { x: -far, y: far, z: far }, { x: far, y: far, z: far },
        { x: far, y: -far, z: far }, { x: -far, y: -far, z: far }
      ].map(projClip);
      eye = projClip({ x: 0, y: 0, z: 0 });
      drawPt = projClip({ x: xClip, y: yClip, z: wClip });
      modeHint = '齐次裁剪 (X,Y,W)：外框恒为45°正方形(X=±W,Y=±W)，调FOV/Aspect只动点';
    } else {
      // NDC 空间：固定长方体 [-1,1] × [-1,1] × [0,1]
      const bScale = 1.65;
      const projNdc = (p) => project3D({ x: p.x * bScale, y: p.y * bScale, z: p.z * 3.2 + 2.4 }, width, height, centerZ);
      nCorners = [
        { x: -1, y: 1, z: 0 }, { x: 1, y: 1, z: 0 },
        { x: 1, y: -1, z: 0 }, { x: -1, y: -1, z: 0 }
      ].map(projNdc);
      fCorners = [
        { x: -1, y: 1, z: 1 }, { x: 1, y: 1, z: 1 },
        { x: 1, y: -1, z: 1 }, { x: -1, y: -1, z: 1 }
      ].map(projNdc);
      eye = null;
      drawPt = projNdc({ x: xNdc, y: yNdc, z: zNdc });
      modeHint = 'NDC 空间：固定盒子 [-1,1]×[-1,1]×[0,1]';
    }

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = t.axis;
    ctx.lineWidth = 1.1;
    if (eye) {
      fCorners.forEach((fc) => {
        ctx.beginPath(); ctx.moveTo(eye.x, eye.y); ctx.lineTo(fc.x, fc.y); ctx.stroke();
      });
    } else {
      for (let i = 0; i < 4; i++) {
        ctx.beginPath(); ctx.moveTo(nCorners[i].x, nCorners[i].y); ctx.lineTo(fCorners[i].x, fCorners[i].y); ctx.stroke();
      }
    }
    ctx.restore();

    drawQuad(ctx, fCorners, t.coral, 'rgba(225, 29, 72, 0.08)', 2.2);
    drawQuad(ctx, nCorners, t.cyan, 'rgba(2, 132, 199, 0.12)', 2.4);

    if (spaceMode === 'view') {
      const pA = fovAxis === 'vertical' ? proj({ x: 0, y: nh, z: near }) : proj({ x: -nw, y: 0, z: near });
      const pB = fovAxis === 'vertical' ? proj({ x: 0, y: -nh, z: near }) : proj({ x: nw, y: 0, z: near });
      ctx.save();
      ctx.strokeStyle = t.amber;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(eye.x, eye.y); ctx.lineTo(pA.x, pA.y);
      ctx.moveTo(eye.x, eye.y); ctx.lineTo(pB.x, pB.y);
      ctx.stroke();

      const angA = Math.atan2(pA.y - eye.y, pA.x - eye.x);
      const angB = Math.atan2(pB.y - eye.y, pB.x - eye.x);
      let dAng = angB - angA;
      while (dAng > Math.PI) dAng -= Math.PI * 2;
      while (dAng < -Math.PI) dAng += Math.PI * 2;
      ctx.beginPath();
      ctx.arc(eye.x, eye.y, 28, angA, angA + dAng, dAng < 0);
      ctx.stroke();

      const midAng = angA + dAng * 0.5;
      ctx.fillStyle = t.amber;
      ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
      ctx.fillText(
        `${fovAxis === 'vertical' ? 'FOV_v' : 'FOV_h'} ${fov}°`,
        eye.x + Math.cos(midAng) * 34,
        eye.y + Math.sin(midAng) * 34 + 4
      );
      ctx.restore();
    }

    if (eye) {
      ctx.fillStyle = t.ink;
      ctx.beginPath();
      ctx.arc(eye.x, eye.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '600 11px "JetBrains Mono", Consolas, monospace';
      ctx.fillText(spaceMode === 'view' ? 'Eye' : 'Origin', eye.x - 24, eye.y - 8);
    }

    if (spaceMode === 'view' && pt.z > 0.05) {
      const hitNear = proj({ x: (pt.x / pt.z) * near, y: (pt.y / pt.z) * near, z: near });
      ctx.save();
      ctx.strokeStyle = 'rgba(5, 150, 105, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(eye.x, eye.y); ctx.lineTo(drawPt.x, drawPt.y); ctx.stroke();
      ctx.fillStyle = t.cyan;
      ctx.beginPath(); ctx.arc(hitNear.x, hitNear.y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.fillStyle = ptCol;
    if (!t.isLight) {
      ctx.shadowColor = ptCol;
      ctx.shadowBlur = 10;
    }
    ctx.beginPath();
    ctx.arc(drawPt.x, drawPt.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = t.muted;
    ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(modeHint, 14, 24);
    ctx.restore();

    out.textContent =
      `FOV_v=${fovV.toFixed(1)}° | FOV_h=${fovH.toFixed(1)}°\n` +
      `sx=${fx.toFixed(2)}, sy=${fy.toFixed(2)}\n` +
      `Clip: (${xClip.toFixed(2)}, ${yClip.toFixed(2)}, ${zClip.toFixed(2)}, ${wClip.toFixed(2)})\n` +
      `NDC:  (${xNdc.toFixed(2)}, ${yNdc.toFixed(2)}, ${zNdc.toFixed(3)})\n` +
      (inside ? '状态：在 3D 视锥体裁剪盒内' : '状态：已越出裁剪边界');

    renderDepthCurve(near, far, pt, A, B);
  }

  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastPt = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || !lastPt) return;
    rotY += (e.clientX - lastPt.x) * 0.01;
    lastPt = { x: e.clientX, y: e.clientY };
    render();
  });
  const endDrag = () => { dragging = false; canvas.style.cursor = 'grab'; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  function setSpaceMode(next) {
    spaceMode = next;
    [
      [btnSpaceView, 'view'],
      [btnSpaceClip, 'clip'],
      [btnSpaceNdc, 'ndc']
    ].forEach(([btn, key]) => {
      if (!btn) return;
      btn.classList.toggle('active', next === key);
    });
    render();
  }

  btnSpaceView?.addEventListener('click', () => setSpaceMode('view'));
  btnSpaceClip?.addEventListener('click', () => setSpaceMode('clip'));
  btnSpaceNdc?.addEventListener('click', () => setSpaceMode('ndc'));

  function setViewProj(ortho) {
    isOrtho = ortho;
    if (btnViewOrtho && btnViewPersp) {
      btnViewOrtho.classList.toggle('active', ortho);
      btnViewPersp.classList.toggle('active', !ortho);
    }
    render();
  }

  btnViewOrtho?.addEventListener('click', () => setViewProj(true));
  btnViewPersp?.addEventListener('click', () => setViewProj(false));

  function setFovAxis(next) {
    fovAxis = next;
    if (fovAxisLabel) fovAxisLabel.textContent = next === 'vertical' ? '垂直 FOV' : '水平 FOV';
    if (btnFovV && btnFovH) {
      btnFovV.classList.toggle('active', next === 'vertical');
      btnFovH.classList.toggle('active', next === 'horizontal');
    }
    render();
  }

  btnFovV?.addEventListener('click', () => setFovAxis('vertical'));
  btnFovH?.addEventListener('click', () => setFovAxis('horizontal'));
  [fovEl, aspectEl, nearEl, farEl, pxEl, pyEl, pzEl].forEach((el) => el?.addEventListener('input', render));
  window.addEventListener('resize', render);
  window.addEventListener('themechange', render);
  render();
})();
