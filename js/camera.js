(() => {
  const { getTheme, setupHiDPI, drawArrow } = window.RenderLab;

  const canvas = document.querySelector('#camCanvas');
  const btnFirst = document.querySelector('#btnCamFirst');
  const btnThird = document.querySelector('#btnCamThird');
  const yawEl = document.querySelector('#yaw');
  const pitchEl = document.querySelector('#pitch');
  const rollEl = document.querySelector('#roll');
  const yawVal = document.querySelector('#yawVal');
  const pitchVal = document.querySelector('#pitchVal');
  const rollVal = document.querySelector('#rollVal');
  const exEl = document.querySelector('#ex');
  const eyEl = document.querySelector('#ey');
  const ezEl = document.querySelector('#ez');
  const out = document.querySelector('#camOut');

  let viewMode = 'first'; // 'first' | 'third'
  let orbitY = -0.68;
  let dragging = false;
  let lastPt = null;

  const deg2rad = (d) => (d * Math.PI) / 180;

  function mul3(A, B) {
    const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        C[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j];
      }
    }
    return C;
  }

  const rotZ = (rad) => { const c = Math.cos(rad), s = Math.sin(rad); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };
  const rotX = (rad) => { const c = Math.cos(rad), s = Math.sin(rad); return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
  const rotY = (rad) => { const c = Math.cos(rad), s = Math.sin(rad); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

  const s = 0.72;
  const cubeVerts = [
    [-s, -s, -s], [s, -s, -s], [s, s, -s], [-s, s, -s],
    [-s, -s, s], [s, -s, s], [s, s, s], [-s, s, s]
  ];
  const cubeEdges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7]
  ];

  function render() {
    const t = getTheme();
    const { ctx, width, height } = setupHiDPI(canvas);
    const yaw = parseFloat(yawEl.value) || 0;
    const pitch = parseFloat(pitchEl.value) || 0;
    const roll = parseFloat(rollEl.value) || 0;
    yawVal.textContent = yaw;
    pitchVal.textContent = pitch;
    rollVal.textContent = roll;

    const eye = [parseFloat(exEl.value) || 0, parseFloat(eyEl.value) || 0, parseFloat(ezEl.value) || 0];
    const R = mul3(rotY(deg2rad(yaw)), mul3(rotX(deg2rad(pitch)), rotZ(deg2rad(roll))));
    const right = [R[0][0], R[1][0], R[2][0]];
    const up = [R[0][1], R[1][1], R[2][1]];
    const forward = [R[0][2], R[1][2], R[2][2]];

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, width, height);

    let projectWorld;
    if (viewMode === 'first') {
      projectWorld = (p) => {
        const d = sub(p, eye);
        const v = [dot(right, d), dot(up, d), dot(forward, d)];
        if (v[2] <= 0.15) return null;
        const f = 330 / v[2];
        return { x: width / 2 + v[0] * f, y: height / 2 - v[1] * f };
      };
    } else {
      // 外部水平正交俯视，同时观察世界立方体与相机位姿 (eye, r, u, f)
      const cy = Math.cos(orbitY), sy = Math.sin(orbitY);
      const pitchExt = 0.28;
      const cx = Math.cos(pitchExt), sx = Math.sin(pitchExt);
      const scale = Math.min(width, height) * 0.088;
      projectWorld = (p) => {
        const dz = p[2] + 1.2;
        const x1 = p[0] * cy - dz * sy;
        const z1 = p[0] * sy + dz * cy;
        const y2 = p[1] * cx + z1 * sx;
        return { x: width * 0.52 + x1 * scale, y: height * 0.54 - y2 * scale };
      };
    }

    // 地面参考网格
    ctx.strokeStyle = t.grid;
    ctx.lineWidth = 1;
    for (let i = -4; i <= 4; i++) {
      const a1 = projectWorld([i, -0.72, -4]), a2 = projectWorld([i, -0.72, 4]);
      if (a1 && a2) { ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.lineTo(a2.x, a2.y); ctx.stroke(); }
      const b1 = projectWorld([-4, -0.72, i]), b2 = projectWorld([4, -0.72, i]);
      if (b1 && b2) { ctx.beginPath(); ctx.moveTo(b1.x, b1.y); ctx.lineTo(b2.x, b2.y); ctx.stroke(); }
    }

    // 世界原点立方体
    const pts = cubeVerts.map(projectWorld);
    ctx.save();
    ctx.strokeStyle = t.ink;
    if (!t.isLight) {
      ctx.shadowColor = 'rgba(56, 189, 248, 0.3)';
      ctx.shadowBlur = 7;
    }
    ctx.lineWidth = 1.8;
    cubeEdges.forEach(([i, j]) => {
      const p1 = pts[i], p2 = pts[j];
      if (p1 && p2) { ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke(); }
    });
    ctx.restore();

    // 世界坐标轴
    const wo = projectWorld([0, 0, 0]);
    if (wo) {
      [
        { pt: projectWorld([1.3, 0, 0]), color: t.coral, label: '+X_w' },
        { pt: projectWorld([0, 1.3, 0]), color: t.emerald, label: '+Y_w' },
        { pt: projectWorld([0, 0, 1.3]), color: t.cyan, label: '+Z_w' }
      ].forEach(({ pt, color, label }) => {
        if (!pt) return;
        drawArrow(ctx, wo, pt, color, { lineWidth: 2.1 });
        ctx.fillStyle = color;
        ctx.font = '600 11px "JetBrains Mono", Consolas, monospace';
        ctx.fillText(label, pt.x + 5, pt.y - 5);
      });
    }

    // 第三人称模式下画出相机眼点 p 与局部轴 (r, u, f)
    if (viewMode === 'third') {
      const ce = projectWorld(eye);
      const cr = projectWorld(add(eye, right, 1.35));
      const cu = projectWorld(add(eye, up, 1.35));
      const cf = projectWorld(add(eye, forward, 1.75));
      if (ce) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = t.amber;
        const fTip = projectWorld(add(eye, forward, 4.2));
        if (fTip) { ctx.beginPath(); ctx.moveTo(ce.x, ce.y); ctx.lineTo(fTip.x, fTip.y); ctx.stroke(); }
        ctx.restore();

        if (cr) drawArrow(ctx, ce, cr, t.coral, { lineWidth: 2.6, glow: !t.isLight });
        if (cu) drawArrow(ctx, ce, cu, t.emerald, { lineWidth: 2.6, glow: !t.isLight });
        if (cf) drawArrow(ctx, ce, cf, t.amber, { lineWidth: 2.8, glow: !t.isLight });

        ctx.fillStyle = t.ink;
        ctx.beginPath(); ctx.arc(ce.x, ce.y, 5, 0, Math.PI * 2); ctx.fill();
        ctx.font = '600 11.5px "JetBrains Mono", Consolas, monospace';
        ctx.fillText('Eye p', ce.x - 36, ce.y + 16);
        if (cf) { ctx.fillStyle = t.amber; ctx.fillText('f(前)', cf.x + 6, cf.y - 4); }
        if (cu) { ctx.fillStyle = t.emerald; ctx.fillText('u(上)', cu.x + 6, cu.y - 4); }
        if (cr) { ctx.fillStyle = t.coral; ctx.fillText('r(右)', cr.x + 6, cr.y + 12); }
      }
      ctx.fillStyle = t.muted;
      ctx.font = '600 11.5px "JetBrains Mono", Consolas, monospace';
      ctx.fillText('外部视角：左右拖拽画布可绕场景水平旋转', 14, 22);
    }

    const fmt = (v) => `(${v[0].toFixed(2)}, ${v[1].toFixed(2)}, ${v[2].toFixed(2)})`;
    out.textContent =
      `r = ${fmt(right)}\n` +
      `u = ${fmt(up)}\n` +
      `f = ${fmt(forward)}\n` +
      `平移列 t = (${(-dot(right, eye)).toFixed(2)}, ${(-dot(up, eye)).toFixed(2)}, ${(-dot(forward, eye)).toFixed(2)})`;
  }

  function setMode(next) {
    viewMode = next;
    canvas.style.cursor = next === 'third' ? 'grab' : 'default';
    if (btnFirst && btnThird) {
      btnFirst.classList.toggle('active', next === 'first');
      btnThird.classList.toggle('active', next === 'third');
    }
    render();
  }

  btnFirst?.addEventListener('click', () => setMode('first'));
  btnThird?.addEventListener('click', () => setMode('third'));

  document.querySelectorAll('[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [yw, pt, rl, x, y, z] = btn.dataset.cam.split(',');
      yawEl.value = yw; pitchEl.value = pt; rollEl.value = rl;
      exEl.value = x; eyEl.value = y; ezEl.value = z;
      render();
    });
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (viewMode !== 'third') return;
    e.preventDefault();
    window.getSelection?.()?.removeAllRanges();
    document.body.classList.add('canvas-dragging');
    dragging = true;
    lastPt = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || !lastPt) return;
    orbitY += (e.clientX - lastPt.x) * 0.01;
    lastPt = { x: e.clientX, y: e.clientY };
    render();
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    document.body.classList.remove('canvas-dragging');
    canvas.style.cursor = viewMode === 'third' ? 'grab' : 'default';
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  [yawEl, pitchEl, rollEl, exEl, eyEl, ezEl].forEach((el) => el.addEventListener('input', render));
  window.addEventListener('resize', render);
  window.addEventListener('themechange', render);
  render();
})();
