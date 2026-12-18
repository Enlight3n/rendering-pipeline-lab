(() => {
  const { getTheme, setupHiDPI, drawArrow, drawHandle, bindDragHandles } = window.RenderLab;
  const EPS = 1e-9;

  function edgeFn(a, b, p) {
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  }

  // 左下原点（+x 向右、+y 向上）逆时针绕序下的 Top-Left 边判定
  function isTopLeftEdge(a, b) {
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    if (ey < -EPS) return true;
    if (Math.abs(ey) <= EPS && ex < -EPS) return true;
    return false;
  }

  function passesRule(e, isTL, rule) {
    if (rule === 'ge') return e >= -EPS;
    if (rule === 'gt') return e > EPS;
    return isTL ? e >= -EPS : e > EPS;
  }

  function rasterizeTriangle(v0, v1, v2, gridW, gridH, rule) {
    const rawArea2 = edgeFn(v0, v1, v2);
    if (Math.abs(rawArea2) <= EPS) {
      return {
        rawArea2: 0,
        area2: 0,
        flipped: false,
        degenerate: true,
        aabb: null,
        ccwVerts: [v0, v1, v2],
        edges: [],
        pixels: new Map()
      };
    }

    const flipped = rawArea2 < 0;
    const a = v0;
    const b = flipped ? v2 : v1;
    const c = flipped ? v1 : v2;
    const area2 = Math.abs(rawArea2);

    const rawMinX = Math.floor(Math.min(a.x, b.x, c.x));
    const rawMaxX = Math.floor(Math.max(a.x, b.x, c.x));
    const rawMinY = Math.floor(Math.min(a.y, b.y, c.y));
    const rawMaxY = Math.floor(Math.max(a.y, b.y, c.y));

    const minX = Math.max(0, rawMinX);
    const maxX = Math.min(gridW - 1, rawMaxX);
    const minY = Math.max(0, rawMinY);
    const maxY = Math.min(gridH - 1, rawMaxY);

    const tl12 = isTopLeftEdge(b, c);
    const tl20 = isTopLeftEdge(c, a);
    const tl01 = isTopLeftEdge(a, b);

    const pixels = new Map();
    if (minX <= maxX && minY <= maxY) {
      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const p = { x: px + 0.5, y: py + 0.5 };
          const e12 = edgeFn(b, c, p);
          const e20 = edgeFn(c, a, p);
          const e01 = edgeFn(a, b, p);
          if (passesRule(e12, tl12, rule) && passesRule(e20, tl20, rule) && passesRule(e01, tl01, rule)) {
            const wA = e12 / area2;
            const wB = e20 / area2;
            const wC = e01 / area2;
            const alpha = wA;
            const beta = flipped ? wC : wB;
            const gamma = flipped ? wB : wC;
            pixels.set(`${px},${py}`, { px, py, alpha, beta, gamma });
          }
        }
      }
    }

    return {
      rawArea2,
      area2,
      flipped,
      degenerate: false,
      aabb: minX <= maxX && minY <= maxY ? { minX, maxX, minY, maxY } : null,
      ccwVerts: [a, b, c],
      edges: [
        { from: b, to: c, isTL: tl12 },
        { from: c, to: a, isTL: tl20 },
        { from: a, to: b, isTL: tl01 }
      ],
      pixels
    };
  }

  /* ========================================================================
     实验 5A：左下原点像素网格、重心坐标与 Top-Left 共享边对比
     ======================================================================== */
  function initRasterLab() {
    const canvas = document.getElementById('rasterCanvas');
    const out = document.getElementById('rasterOut');
    if (!canvas || !out) return;

    const GRID_W = 14;
    const GRID_H = 10;

    const state = {
      mode: 'single', // 'single' | 'shared'
      rule: 'tl',     // 'tl' | 'ge' | 'gt'
      snapHalf: true,
      drag: { activeId: null, hoveredId: null },
      hoverCell: null,
      singleVerts: [
        { id: 'v0', label: 'V0', x: 2.0, y: 1.5 },
        { id: 'v1', label: 'V1', x: 12.0, y: 2.5 },
        { id: 'v2', label: 'V2', x: 6.5, y: 8.5 }
      ],
      sharedVerts: [
        { id: 'p0', label: 'A', x: 2.5, y: 1.5 },
        { id: 'p1', label: 'B', x: 11.5, y: 1.5 },
        { id: 'p2', label: 'C', x: 10.5, y: 9.5 },
        { id: 'p3', label: 'D', x: 2.5, y: 8.5 }
      ]
    };

    const btnModeSingle = document.getElementById('btnModeSingle');
    const btnModeShared = document.getElementById('btnModeShared');
    const ruleBar = document.getElementById('ruleBar');
    const presetsSingle = document.getElementById('rasterPresetsSingle');
    const presetsShared = document.getElementById('rasterPresetsShared');
    const btnSnapHalf = document.getElementById('btnSnapHalf');

    const btnRuleTL = document.getElementById('btnRuleTL');
    const btnRuleGE = document.getElementById('btnRuleGE');
    const btnRuleGT = document.getElementById('btnRuleGT');

    const singlePresetBtns = [
      document.getElementById('btnPresetStd'),
      document.getElementById('btnPresetEdge'),
      document.getElementById('btnPresetClip'),
      document.getElementById('btnPresetDegen')
    ];
    const sharedPresetBtns = [
      document.getElementById('btnSharedDiag'),
      document.getElementById('btnSharedHoriz'),
      document.getElementById('btnSharedVert')
    ];

    let layout = { originX: 40, originY: 420, cell: 38, width: 640, height: 470 };

    function computeLayout(width, height) {
      const padL = 42;
      const padR = 24;
      const padT = 32;
      const padB = 40;
      const cell = Math.floor(Math.min((width - padL - padR) / GRID_W, (height - padT - padB) / GRID_H));
      const gridPixelW = cell * GRID_W;
      const gridPixelH = cell * GRID_H;
      const originX = Math.floor((width - gridPixelW) / 2) + 8;
      const originY = Math.floor((height + gridPixelH) / 2) - 4;
      layout = { originX, originY, cell, width, height };
    }

    function gridToCanvas(gx, gy) {
      return {
        x: layout.originX + gx * layout.cell,
        y: layout.originY - gy * layout.cell
      };
    }

    function canvasToGrid(cx, cy) {
      return {
        x: (cx - layout.originX) / layout.cell,
        y: (layout.originY - cy) / layout.cell
      };
    }

    function activeVerts() {
      return state.mode === 'single' ? state.singleVerts : state.sharedVerts;
    }

    function setActiveGroup(btns, target) {
      btns.forEach((b) => b && b.classList.toggle('active', b === target));
    }

    function setMode(mode) {
      state.mode = mode;
      btnModeSingle.classList.toggle('active', mode === 'single');
      btnModeShared.classList.toggle('active', mode === 'shared');
      presetsSingle.style.display = mode === 'single' ? '' : 'none';
      presetsShared.style.display = mode === 'shared' ? '' : 'none';
      ruleBar.style.display = mode === 'shared' ? '' : 'none';
      render();
    }

    function setRule(rule) {
      state.rule = rule;
      btnRuleTL.classList.toggle('active', rule === 'tl');
      btnRuleGE.classList.toggle('active', rule === 'ge');
      btnRuleGT.classList.toggle('active', rule === 'gt');
      render();
    }

    btnModeSingle?.addEventListener('click', () => setMode('single'));
    btnModeShared?.addEventListener('click', () => setMode('shared'));
    btnRuleTL?.addEventListener('click', () => setRule('tl'));
    btnRuleGE?.addEventListener('click', () => setRule('ge'));
    btnRuleGT?.addEventListener('click', () => setRule('gt'));

    btnSnapHalf?.addEventListener('click', () => {
      state.snapHalf = !state.snapHalf;
      btnSnapHalf.classList.toggle('active', state.snapHalf);
    });

    document.getElementById('btnPresetStd')?.addEventListener('click', (e) => {
      state.singleVerts[0] = { id: 'v0', label: 'V0', x: 2.0, y: 1.5 };
      state.singleVerts[1] = { id: 'v1', label: 'V1', x: 12.0, y: 2.5 };
      state.singleVerts[2] = { id: 'v2', label: 'V2', x: 6.5, y: 8.5 };
      setActiveGroup(singlePresetBtns, e.currentTarget);
      render();
    });

    document.getElementById('btnPresetFlip')?.addEventListener('click', () => {
      const tmpX = state.singleVerts[1].x;
      const tmpY = state.singleVerts[1].y;
      state.singleVerts[1].x = state.singleVerts[2].x;
      state.singleVerts[1].y = state.singleVerts[2].y;
      state.singleVerts[2].x = tmpX;
      state.singleVerts[2].y = tmpY;
      render();
    });

    document.getElementById('btnPresetEdge')?.addEventListener('click', (e) => {
      state.singleVerts[0] = { id: 'v0', label: 'V0', x: 2.5, y: 1.5 };
      state.singleVerts[1] = { id: 'v1', label: 'V1', x: 10.5, y: 1.5 };
      state.singleVerts[2] = { id: 'v2', label: 'V2', x: 2.5, y: 9.5 };
      setActiveGroup(singlePresetBtns, e.currentTarget);
      render();
    });

    document.getElementById('btnPresetClip')?.addEventListener('click', (e) => {
      state.singleVerts[0] = { id: 'v0', label: 'V0', x: -1.5, y: 2.0 };
      state.singleVerts[1] = { id: 'v1', label: 'V1', x: 11.0, y: 1.0 };
      state.singleVerts[2] = { id: 'v2', label: 'V2', x: 7.5, y: 11.5 };
      setActiveGroup(singlePresetBtns, e.currentTarget);
      render();
    });

    document.getElementById('btnPresetDegen')?.addEventListener('click', (e) => {
      state.singleVerts[0] = { id: 'v0', label: 'V0', x: 2.5, y: 2.5 };
      state.singleVerts[1] = { id: 'v1', label: 'V1', x: 7.0, y: 5.5 };
      state.singleVerts[2] = { id: 'v2', label: 'V2', x: 11.5, y: 8.5 };
      setActiveGroup(singlePresetBtns, e.currentTarget);
      render();
    });

    document.getElementById('btnSharedDiag')?.addEventListener('click', (e) => {
      state.sharedVerts[0] = { id: 'p0', label: 'A', x: 2.5, y: 1.5 };
      state.sharedVerts[1] = { id: 'p1', label: 'B', x: 11.5, y: 1.5 };
      state.sharedVerts[2] = { id: 'p2', label: 'C', x: 10.5, y: 9.5 };
      state.sharedVerts[3] = { id: 'p3', label: 'D', x: 2.5, y: 8.5 };
      setActiveGroup(sharedPresetBtns, e.currentTarget);
      render();
    });

    document.getElementById('btnSharedHoriz')?.addEventListener('click', (e) => {
      state.sharedVerts[0] = { id: 'p0', label: 'A', x: 2.5, y: 5.5 };
      state.sharedVerts[1] = { id: 'p1', label: 'B', x: 7.5, y: 1.5 };
      state.sharedVerts[2] = { id: 'p2', label: 'C', x: 11.5, y: 5.5 };
      state.sharedVerts[3] = { id: 'p3', label: 'D', x: 6.5, y: 9.5 };
      setActiveGroup(sharedPresetBtns, e.currentTarget);
      render();
    });

    document.getElementById('btnSharedVert')?.addEventListener('click', (e) => {
      state.sharedVerts[0] = { id: 'p0', label: 'A', x: 6.5, y: 1.5 };
      state.sharedVerts[1] = { id: 'p1', label: 'B', x: 12.0, y: 5.5 };
      state.sharedVerts[2] = { id: 'p2', label: 'C', x: 6.5, y: 8.5 };
      state.sharedVerts[3] = { id: 'p3', label: 'D', x: 1.5, y: 4.5 };
      setActiveGroup(sharedPresetBtns, e.currentTarget);
      render();
    });

    bindDragHandles(
      canvas,
      () =>
        activeVerts().map((v) => {
          const pt = gridToCanvas(v.x, v.y);
          return { id: v.id, x: pt.x, y: pt.y };
        }),
      (id, pos) => {
        const g = canvasToGrid(pos.x, pos.y);
        let gx = Math.max(-2.5, Math.min(GRID_W + 2.5, g.x));
        let gy = Math.max(-2.0, Math.min(GRID_H + 2.0, g.y));
        if (state.snapHalf) {
          gx = Math.round(gx * 2) / 2;
          gy = Math.round(gy * 2) / 2;
        } else {
          gx = Math.round(gx * 20) / 20;
          gy = Math.round(gy * 20) / 20;
        }
        const v = activeVerts().find((item) => item.id === id);
        if (v) {
          v.x = gx;
          v.y = gy;
          render();
        }
      },
      (dragState) => {
        state.drag = dragState;
        render();
      }
    );

    canvas.addEventListener('pointermove', (e) => {
      if (state.drag.activeId) return;
      const rect = canvas.getBoundingClientRect();
      const g = canvasToGrid(e.clientX - rect.left, e.clientY - rect.top);
      const px = Math.floor(g.x);
      const py = Math.floor(g.y);
      const next = px >= 0 && px < GRID_W && py >= 0 && py < GRID_H ? { px, py } : null;
      const prev = state.hoverCell;
      if ((next?.px ?? -1) !== (prev?.px ?? -1) || (next?.py ?? -1) !== (prev?.py ?? -1)) {
        state.hoverCell = next;
        render();
      }
    });

    canvas.addEventListener('pointerleave', () => {
      if (state.hoverCell) {
        state.hoverCell = null;
        render();
      }
    });

    function drawBaseGrid(ctx, t) {
      const { originX, originY, cell, width, height } = layout;
      ctx.fillStyle = t.bg;
      ctx.fillRect(0, 0, width, height);

      // 网格背景与像素格线
      ctx.save();
      ctx.strokeStyle = t.isLight ? 'rgba(15, 23, 42, 0.11)' : 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= GRID_W; i++) {
        const x = originX + i * cell + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, originY);
        ctx.lineTo(x, originY - GRID_H * cell);
        ctx.stroke();
      }
      for (let j = 0; j <= GRID_H; j++) {
        const y = originY - j * cell + 0.5;
        ctx.beginPath();
        ctx.moveTo(originX, y);
        ctx.lineTo(originX + GRID_W * cell, y);
        ctx.stroke();
      }

      // 坐标刻度
      ctx.fillStyle = t.muted;
      ctx.font = '500 10.5px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i < GRID_W; i++) {
        ctx.fillText(String(i), originX + (i + 0.5) * cell, originY + 6);
      }
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let j = 0; j < GRID_H; j++) {
        ctx.fillText(String(j), originX - 8, originY - (j + 0.5) * cell);
      }

      // 原点与轴向标注
      ctx.fillStyle = t.ink;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText('(0,0)', originX - 6, originY + 6);
      ctx.textAlign = 'left';
      ctx.fillStyle = t.muted;
      ctx.fillText('+x →', originX + GRID_W * cell - 26, originY + 21);
      ctx.fillText('↑ +y', originX - 34, originY - GRID_H * cell - 16);
      ctx.restore();
    }

    function drawPixelCenters(ctx, t) {
      const { originX, originY, cell } = layout;
      ctx.save();
      ctx.fillStyle = t.isLight ? 'rgba(15, 23, 42, 0.22)' : 'rgba(148, 163, 184, 0.28)';
      for (let py = 0; py < GRID_H; py++) {
        for (let px = 0; px < GRID_W; px++) {
          const cx = originX + (px + 0.5) * cell;
          const cy = originY - (py + 0.5) * cell;
          ctx.beginPath();
          ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    function fillCell(ctx, px, py, fill, stroke) {
      const { originX, originY, cell } = layout;
      const x = originX + px * cell;
      const y = originY - (py + 1) * cell;
      ctx.fillStyle = fill;
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.4;
        ctx.strokeRect(x + 1.5, y + 1.5, cell - 3, cell - 3);
      }
    }

    function drawCellTag(ctx, px, py, text, color) {
      const { originX, originY, cell } = layout;
      const cx = originX + (px + 0.5) * cell;
      const cy = originY - (py + 0.5) * cell;
      ctx.save();
      ctx.fillStyle = color;
      ctx.font = '700 10px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, cx, cy);
      ctx.restore();
    }

    function drawSingleMode(ctx, t) {
      const [v0, v1, v2] = state.singleVerts;
      const res = rasterizeTriangle(v0, v1, v2, GRID_W, GRID_H, 'tl');

      // 填充覆盖像素（柔和重心混色）
      res.pixels.forEach(({ px, py, alpha, beta, gamma }) => {
        const r = Math.round(56 * alpha + 52 * beta + 167 * gamma);
        const g = Math.round(189 * alpha + 211 * beta + 139 * gamma);
        const b = Math.round(248 * alpha + 153 * beta + 250 * gamma);
        const a = t.isLight ? 0.34 : 0.30;
        fillCell(ctx, px, py, `rgba(${r},${g},${b},${a})`);
      });

      drawPixelCenters(ctx, t);

      // AABB 裁剪框
      if (res.aabb) {
        const { minX, maxX, minY, maxY } = res.aabb;
        const pBL = gridToCanvas(minX, minY);
        const pTR = gridToCanvas(maxX + 1, maxY + 1);
        ctx.save();
        ctx.strokeStyle = t.amber;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(pBL.x, pTR.y, pTR.x - pBL.x, pBL.y - pTR.y);
        ctx.fillStyle = t.amber;
        ctx.font = '600 10.5px "JetBrains Mono", Consolas, monospace';
        ctx.fillText(`AABB [${minX}..${maxX}]×[${minY}..${maxY}]`, pBL.x + 4, Math.max(16, pTR.y - 6));
        ctx.restore();
      }

      // 悬停像素的子三角形面积示意图
      if (state.hoverCell && !res.degenerate) {
        const { px, py } = state.hoverCell;
        const pCenter = gridToCanvas(px + 0.5, py + 0.5);
        const c0 = gridToCanvas(v0.x, v0.y);
        const c1 = gridToCanvas(v1.x, v1.y);
        const c2 = gridToCanvas(v2.x, v2.y);

        ctx.save();
        ctx.strokeStyle = t.ink;
        ctx.globalAlpha = 0.32;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        [c0, c1, c2].forEach((c) => {
          ctx.beginPath();
          ctx.moveTo(pCenter.x, pCenter.y);
          ctx.lineTo(c.x, c.y);
          ctx.stroke();
        });
        ctx.restore();

        fillCell(ctx, px, py, 'transparent', t.ink);
        ctx.save();
        ctx.fillStyle = t.ink;
        ctx.beginPath();
        ctx.arc(pCenter.x, pCenter.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 三角形有向边（规范化 CCW 方向：绿 = Top-Left，红虚线 = 非 Top-Left）
      if (!res.degenerate) {
        res.edges.forEach((ed) => {
          const pFrom = gridToCanvas(ed.from.x, ed.from.y);
          const pTo = gridToCanvas(ed.to.x, ed.to.y);
          drawArrow(ctx, pFrom, pTo, ed.isTL ? t.emerald : t.coral, {
            lineWidth: ed.isTL ? 2.4 : 1.9,
            dashed: !ed.isTL,
            head: 8
          });
        });
      } else {
        const p0 = gridToCanvas(v0.x, v0.y);
        const p2 = gridToCanvas(v2.x, v2.y);
        ctx.save();
        ctx.strokeStyle = t.coral;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
      }

      // 图例（顶部一行）
      ctx.save();
      ctx.font = '600 11px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = t.emerald;
      ctx.fillText('━ Top-Left 边 (E≥0)', layout.originX, 16);
      ctx.fillStyle = t.coral;
      ctx.fillText('┄ 其余边 (E>0)', layout.originX + 162, 16);
      ctx.restore();

      // 顶点手柄
      const handleColors = [t.cyan, t.emerald, t.violet];
      state.singleVerts.forEach((v, idx) => {
        const pt = gridToCanvas(v.x, v.y);
        drawHandle(ctx, pt, handleColors[idx], `${v.label}(${v.x.toFixed(1)},${v.y.toFixed(1)})`, {
          hovered: state.drag.hoveredId === v.id,
          active: state.drag.activeId === v.id
        });
      });

      // 读数面板
      const windLabel = res.degenerate
        ? '退化（Δ = 0，早退不绘制）'
        : res.rawArea2 > 0
          ? `逆时针 CCW（Δ = +${res.rawArea2.toFixed(2)}）`
          : `顺时针 CW（Δ = ${res.rawArea2.toFixed(2)} → 已规范化）`;

      let hoverLine = '悬停任意像素格查看采样中心 (i+0.5, j+0.5) 的边函数与重心坐标';
      if (state.hoverCell && !res.degenerate) {
        const { px, py } = state.hoverCell;
        const p = { x: px + 0.5, y: py + 0.5 };
        const [a, b, c] = res.ccwVerts;
        const e12 = edgeFn(b, c, p);
        const e20 = edgeFn(c, a, p);
        const e01 = edgeFn(a, b, p);
        const wA = e12 / res.area2;
        const wB = e20 / res.area2;
        const wC = e01 / res.area2;
        const alpha = wA;
        const beta = res.flipped ? wC : wB;
        const gamma = res.flipped ? wB : wC;
        const hit = res.pixels.has(`${px},${py}`);
        hoverLine =
          `采样格 (${px}, ${py}) · P(${p.x.toFixed(1)}, ${p.y.toFixed(1)}) → ${hit ? '覆盖 ✓' : '未覆盖 ✗'}\n` +
          `CCW 边函数：E₁₂=${e12.toFixed(2)}  E₂₀=${e20.toFixed(2)}  E₀₁=${e01.toFixed(2)}\n` +
          `重心坐标：α=${alpha.toFixed(3)}  β=${beta.toFixed(3)}  γ=${gamma.toFixed(3)}  (和=${(alpha + beta + gamma).toFixed(3)})`;
      }

      out.textContent =
        `绕序与有向面积：${windLabel}\n` +
        `覆盖像素数：${res.pixels.size}（AABB ${res.aabb ? `[${res.aabb.minX}..${res.aabb.maxX}]×[${res.aabb.minY}..${res.aabb.maxY}]` : '空'}）\n` +
        hoverLine;
    }

    function drawSharedMode(ctx, t) {
      const [p0, p1, p2, p3] = state.sharedVerts;
      const r1 = rasterizeTriangle(p0, p1, p2, GRID_W, GRID_H, state.rule);
      const r2 = rasterizeTriangle(p0, p2, p3, GRID_W, GRID_H, state.rule);

      // 参考“理想无裂缝”集合（Top-Left 下两三角形的并集）以精确标出 >0 模式下的漏画裂缝
      const ref1 = rasterizeTriangle(p0, p1, p2, GRID_W, GRID_H, 'tl');
      const ref2 = rasterizeTriangle(p0, p2, p3, GRID_W, GRID_H, 'tl');
      const idealUnion = new Set([...ref1.pixels.keys(), ...ref2.pixels.keys()]);

      const overlapKeys = [];
      const crackKeys = [];

      // 填充 T1 / T2 像素
      r1.pixels.forEach(({ px, py }, key) => {
        if (r2.pixels.has(key)) {
          overlapKeys.push({ px, py });
        } else {
          fillCell(ctx, px, py, t.isLight ? 'rgba(2, 132, 199, 0.28)' : 'rgba(56, 189, 248, 0.28)');
        }
      });

      r2.pixels.forEach(({ px, py }, key) => {
        if (!r1.pixels.has(key)) {
          fillCell(ctx, px, py, t.isLight ? 'rgba(124, 58, 237, 0.26)' : 'rgba(167, 139, 250, 0.28)');
        }
      });

      // 标出重复着色（>= 0 模式）
      overlapKeys.forEach(({ px, py }) => {
        fillCell(ctx, px, py, t.isLight ? 'rgba(225, 29, 72, 0.34)' : 'rgba(251, 113, 133, 0.36)', t.coral);
        drawCellTag(ctx, px, py, '×2', t.coral);
      });

      // 标出共享边裂缝（> 0 模式）
      if (state.rule === 'gt') {
        idealUnion.forEach((key) => {
          if (!r1.pixels.has(key) && !r2.pixels.has(key)) {
            const [px, py] = key.split(',').map(Number);
            // 只标记真正在内部/共享边上（处于两个三角形 >=0 交集内）的像素
            const p = { x: px + 0.5, y: py + 0.5 };
            const onShared = Math.abs(edgeFn(p0, p2, p)) <= EPS;
            if (onShared) {
              crackKeys.push({ px, py });
              fillCell(ctx, px, py, t.isLight ? 'rgba(217, 119, 6, 0.28)' : 'rgba(251, 191, 36, 0.28)', t.amber);
              drawCellTag(ctx, px, py, '漏', t.amber);
            }
          }
        });
      }

      drawPixelCenters(ctx, t);

      // 绘制两个三角形外框与高亮共享边 A-C
      const c0 = gridToCanvas(p0.x, p0.y);
      const c1 = gridToCanvas(p1.x, p1.y);
      const c2 = gridToCanvas(p2.x, p2.y);
      const c3 = gridToCanvas(p3.x, p3.y);

      ctx.save();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = t.cyan;
      ctx.beginPath();
      ctx.moveTo(c0.x, c0.y); ctx.lineTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y);
      ctx.stroke();

      ctx.strokeStyle = t.violet;
      ctx.beginPath();
      ctx.moveTo(c2.x, c2.y); ctx.lineTo(c3.x, c3.y); ctx.lineTo(c0.x, c0.y);
      ctx.stroke();

      // 公共边粗高亮
      ctx.strokeStyle = t.emerald;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(c0.x, c0.y); ctx.lineTo(c2.x, c2.y);
      ctx.stroke();
      ctx.restore();

      // 顶部图例
      ctx.save();
      ctx.font = '600 11px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = t.cyan;
      ctx.fillText('■ T1 (A-B-C)', layout.originX, 16);
      ctx.fillStyle = t.violet;
      ctx.fillText('■ T2 (A-C-D)', layout.originX + 106, 16);
      ctx.fillStyle = t.emerald;
      ctx.fillText('━ 共享边 A-C', layout.originX + 212, 16);
      ctx.restore();

      // 4 个手柄
      const cols = [t.emerald, t.cyan, t.emerald, t.violet];
      state.sharedVerts.forEach((v, idx) => {
        const pt = gridToCanvas(v.x, v.y);
        drawHandle(ctx, pt, cols[idx], `${v.label}(${v.x.toFixed(1)},${v.y.toFixed(1)})`, {
          hovered: state.drag.hoveredId === v.id,
          active: state.drag.activeId === v.id
        });
      });

      const ruleText = state.rule === 'tl' ? 'Top-Left Rule' : state.rule === 'ge' ? '全部 ≥ 0（允许压线）' : '全部 > 0（拒绝压线）';
      const statusText =
        overlapKeys.length > 0
          ? `异常：共享边有 ${overlapKeys.length} 个像素被两三角形重复着色（×2）！`
          : crackKeys.length > 0
            ? `异常：共享边有 ${crackKeys.length} 个像素被两侧同时拒绝，裂出黑缝！`
            : '完好：共享边上 0 重绘、0 裂缝，每颗压线像素归属唯一一侧 ✓';

      out.textContent =
        `当前规则：${ruleText}\n` +
        `T1 像素：${r1.pixels.size}   T2 像素：${r2.pixels.size}   重绘：${overlapKeys.length}   裂缝：${crackKeys.length}\n` +
        statusText;
    }

    function render() {
      const { ctx, width, height } = setupHiDPI(canvas);
      const t = getTheme();
      computeLayout(width, height);
      drawBaseGrid(ctx, t);
      if (state.mode === 'single') drawSingleMode(ctx, t);
      else drawSharedMode(ctx, t);
    }

    window.addEventListener('resize', render);
    window.addEventListener('themechange', render);
    render();
  }

  /* ========================================================================
     实验 5B：透视校正插值 vs 屏幕线性插值（棋盘格斜面 + 1D 深度/属性剖面）
     ======================================================================== */
  function initPerspLab() {
    const canvas = document.getElementById('perspCanvas');
    const out = document.getElementById('perspOut');
    if (!canvas || !out) return;

    const w0Slider = document.getElementById('w0Slider');
    const w1Slider = document.getElementById('w1Slider');
    const probeSlider = document.getElementById('probeSlider');
    const w0Val = document.getElementById('w0Val');
    const w1Val = document.getElementById('w1Val');
    const probeVal = document.getElementById('probeVal');

    const btnDepthEqual = document.getElementById('btnDepthEqual');
    const btnDepthMid = document.getElementById('btnDepthMid');
    const btnDepthSteep = document.getElementById('btnDepthSteep');
    const btnTexChecker = document.getElementById('btnTexChecker');
    const btnTexColor = document.getElementById('btnTexColor');
    const btnShowDiag = document.getElementById('btnShowDiag');

    const state = {
      w0: 1.2,
      w1: 7.2,
      probe: 0.5,
      texMode: 'checker', // 'checker' | 'color'
      showDiag: true,
      draggingProbe: false
    };

    // 用于 1D 曲线的固定参考近/远平面（覆盖 w∈[1, 12]）
    const Z_NEAR = 0.8;
    const Z_FAR = 14.0;
    function zToNdc(z) {
      return (Z_FAR / (Z_FAR - Z_NEAR)) * (1 - Z_NEAR / z);
    }

    let plotRect = { x: 56, y: 312, w: 540, h: 140 };

    // 复用离屏小画布做像素级软件光栅化，保证高帧率拖动
    const offCanvas = document.createElement('canvas');
    const offCtx = offCanvas.getContext('2d');

    function syncPresetActive() {
      const ratio = state.w1 / state.w0;
      btnDepthEqual?.classList.toggle('active', Math.abs(ratio - 1) < 0.08);
      btnDepthMid?.classList.toggle('active', Math.abs(ratio - 3) < 0.15);
      btnDepthSteep?.classList.toggle('active', Math.abs(ratio - 6) < 0.25);
    }

    function applyDepth(w0, w1) {
      state.w0 = w0;
      state.w1 = w1;
      w0Slider.value = String(w0);
      w1Slider.value = String(w1);
      w0Val.textContent = w0.toFixed(1);
      w1Val.textContent = w1.toFixed(1);
      syncPresetActive();
      render();
    }

    w0Slider?.addEventListener('input', () => {
      state.w0 = parseFloat(w0Slider.value);
      w0Val.textContent = state.w0.toFixed(1);
      syncPresetActive();
      render();
    });

    w1Slider?.addEventListener('input', () => {
      state.w1 = parseFloat(w1Slider.value);
      w1Val.textContent = state.w1.toFixed(1);
      syncPresetActive();
      render();
    });

    probeSlider?.addEventListener('input', () => {
      state.probe = parseFloat(probeSlider.value);
      probeVal.textContent = state.probe.toFixed(2);
      render();
    });

    btnDepthEqual?.addEventListener('click', () => applyDepth(2.0, 2.0));
    btnDepthMid?.addEventListener('click', () => applyDepth(1.5, 4.5));
    btnDepthSteep?.addEventListener('click', () => applyDepth(1.2, 7.2));

    btnTexChecker?.addEventListener('click', () => {
      state.texMode = 'checker';
      btnTexChecker.classList.add('active');
      btnTexColor.classList.remove('active');
      render();
    });

    btnTexColor?.addEventListener('click', () => {
      state.texMode = 'color';
      btnTexColor.classList.add('active');
      btnTexChecker.classList.remove('active');
      render();
    });

    btnShowDiag?.addEventListener('click', () => {
      state.showDiag = !state.showDiag;
      btnShowDiag.classList.toggle('active', state.showDiag);
      render();
    });

    // 允许直接在下方 1D 曲线图上点击/拖动采样探针 s
    function updateProbeFromPointer(e) {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const s = Math.max(0, Math.min(1, (x - plotRect.x) / plotRect.w));
      state.probe = Math.round(s * 100) / 100;
      probeSlider.value = String(state.probe);
      probeVal.textContent = state.probe.toFixed(2);
      render();
    }

    canvas.addEventListener('pointerdown', (e) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x >= plotRect.x - 10 && x <= plotRect.x + plotRect.w + 10 && y >= plotRect.y - 12 && y <= plotRect.y + plotRect.h + 18) {
        e.preventDefault();
        window.getSelection?.()?.removeAllRanges();
        document.body.classList.add('canvas-dragging');
        state.draggingProbe = true;
        canvas.setPointerCapture(e.pointerId);
        updateProbeFromPointer(e);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (state.draggingProbe) {
        updateProbeFromPointer(e);
      }
    });

    const endProbe = () => {
      if (!state.draggingProbe) return;
      state.draggingProbe = false;
      document.body.classList.remove('canvas-dragging');
    };
    canvas.addEventListener('pointerup', endProbe);
    canvas.addEventListener('pointercancel', endProbe);

    function sampleTexture(u, v, isLight) {
      if (state.texMode === 'checker') {
        const tiles = 8;
        const iu = Math.floor(u * tiles);
        const iv = Math.floor(v * tiles);
        const odd = (iu + iv) & 1;
        if (isLight) {
          return odd ? [226, 232, 240] : [15, 118, 178];
        }
        return odd ? [38, 49, 68] : [56, 189, 248];
      }
      // 双色渐变：近端青色 (v=0) -> 远端珊瑚红 (v=1)，叠加横向亮度条纹
      const t = Math.max(0, Math.min(1, v));
      const stripe = (Math.floor(u * 8) & 1) ? 1.0 : 0.86;
      const r = Math.round((2 + (225 - 2) * t) * stripe);
      const g = Math.round((132 + (29 - 132) * t) * stripe);
      const b = Math.round((199 + (72 - 199) * t) * stripe);
      return [r, g, b];
    }

    function rasterQuadToImageData(imgData, qW, qH, quadVerts, perspectiveCorrect, isLight) {
      const data = imgData.data;
      const tris = [
        [quadVerts[0], quadVerts[1], quadVerts[2]],
        [quadVerts[0], quadVerts[2], quadVerts[3]]
      ];

      for (const [v0, v1, v2] of tris) {
        const area2 = (v1.x - v0.x) * (v2.y - v0.y) - (v1.y - v0.y) * (v2.x - v0.x);
        if (Math.abs(area2) < 1e-6) continue;
        const invArea = 1 / area2;

        const minX = Math.max(0, Math.floor(Math.min(v0.x, v1.x, v2.x)));
        const maxX = Math.min(qW - 1, Math.ceil(Math.max(v0.x, v1.x, v2.x)));
        const minY = Math.max(0, Math.floor(Math.min(v0.y, v1.y, v2.y)));
        const maxY = Math.min(qH - 1, Math.ceil(Math.max(v0.y, v1.y, v2.y)));

        const iw0 = 1 / v0.w, iw1 = 1 / v1.w, iw2 = 1 / v2.w;
        const u0w = v0.u * iw0, u1w = v1.u * iw1, u2w = v2.u * iw2;
        const v0w = v0.v * iw0, v1w = v1.v * iw1, v2w = v2.v * iw2;

        for (let py = minY; py <= maxY; py++) {
          const y = py + 0.5;
          for (let px = minX; px <= maxX; px++) {
            const x = px + 0.5;
            const e12 = (v2.x - v1.x) * (y - v1.y) - (v2.y - v1.y) * (x - v1.x);
            const e20 = (v0.x - v2.x) * (y - v2.y) - (v0.y - v2.y) * (x - v2.x);
            const e01 = (v1.x - v0.x) * (y - v0.y) - (v1.y - v0.y) * (x - v0.x);
            const a = e12 * invArea;
            const b = e20 * invArea;
            const c = e01 * invArea;
            if (a >= -1e-4 && b >= -1e-4 && c >= -1e-4) {
              let u, v;
              if (perspectiveCorrect) {
                const invW = a * iw0 + b * iw1 + c * iw2;
                const w = 1 / invW;
                u = (a * u0w + b * u1w + c * u2w) * w;
                v = (a * v0w + b * v1w + c * v2w) * w;
              } else {
                u = a * v0.u + b * v1.u + c * v2.u;
                v = a * v0.v + b * v1.v + c * v2.v;
              }
              const [r, g, bl] = sampleTexture(u, v, isLight);
              const idx = (py * qW + px) * 4;
              data[idx] = r;
              data[idx + 1] = g;
              data[idx + 2] = bl;
              data[idx + 3] = 255;
            }
          }
        }
      }
    }

    function render() {
      const { ctx, width, height } = setupHiDPI(canvas);
      const t = getTheme();

      ctx.fillStyle = t.bg;
      ctx.fillRect(0, 0, width, height);

      // ===== 上半部：左右两块斜面四边形软件光栅化对比 =====
      const topY = 34;
      const quadZoneH = 224;
      const gap = 22;
      const boxW = Math.floor((width - 36 - gap) / 2);
      const leftBoxX = 18;
      const rightBoxX = leftBoxX + boxW + gap;

      // 按真实透视比例 1/w 缩放近远半宽（保证右侧透视校正棋盘格严格笔直！）
      const minW = Math.min(state.w0, state.w1);
      const maxHW = Math.floor(boxW * 0.44);
      const hw0 = Math.max(14, maxHW * (minW / state.w0));
      const hw1 = Math.max(14, maxHW * (minW / state.w1));

      const qW = Math.max(120, boxW);
      const qH = quadZoneH;
      const cx = qW / 2;
      const yBot = qH - 18;
      const yTop = 18;

      const quadVerts = [
        { x: cx - hw0, y: yBot, u: 0, v: 0, w: state.w0 }, // V0 左下（近端）
        { x: cx + hw0, y: yBot, u: 1, v: 0, w: state.w0 }, // V1 右下（近端）
        { x: cx + hw1, y: yTop, u: 1, v: 1, w: state.w1 }, // V2 右上（远端）
        { x: cx - hw1, y: yTop, u: 0, v: 1, w: state.w1 }  // V3 左上（远端）
      ];

      offCanvas.width = qW;
      offCanvas.height = qH;

      const panels = [
        { x: leftBoxX, title: '错误：屏幕空间直接线性插值', color: t.coral, persp: false },
        { x: rightBoxX, title: '正确：1/ClipW 透视校正插值', color: t.cyan, persp: true }
      ];

      panels.forEach((p) => {
        // 面板底框
        ctx.save();
        ctx.fillStyle = t.isLight ? '#ffffff' : '#161c28';
        ctx.strokeStyle = t.isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 1;
        ctx.fillRect(p.x, topY, boxW, quadZoneH);
        ctx.strokeRect(p.x, topY, boxW, quadZoneH);

        // 标题
        ctx.fillStyle = p.color;
        ctx.font = '700 11.5px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(p.title, p.x + 2, topY - 10);
        ctx.restore();

        // 软件光栅化写入离屏缓冲
        const imgData = offCtx.createImageData(qW, qH);
        rasterQuadToImageData(imgData, qW, qH, quadVerts, p.persp, t.isLight);
        offCtx.putImageData(imgData, 0, 0);
        ctx.drawImage(offCanvas, p.x, topY, boxW, quadZoneH);

        // 边框、对角线与当前剖面采样线 y(s)
        ctx.save();
        ctx.translate(p.x, topY);
        ctx.strokeStyle = t.isLight ? 'rgba(15, 23, 42, 0.35)' : 'rgba(226, 232, 240, 0.35)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(quadVerts[0].x, quadVerts[0].y);
        ctx.lineTo(quadVerts[1].x, quadVerts[1].y);
        ctx.lineTo(quadVerts[2].x, quadVerts[2].y);
        ctx.lineTo(quadVerts[3].x, quadVerts[3].y);
        ctx.closePath();
        ctx.stroke();

        if (state.showDiag) {
          ctx.strokeStyle = t.amber;
          ctx.lineWidth = 1.4;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(quadVerts[0].x, quadVerts[0].y);
          ctx.lineTo(quadVerts[2].x, quadVerts[2].y);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // 剖面行指示线（从底部 s=0 到顶部 s=1）
        const probeY = yBot + (yTop - yBot) * state.probe;
        const hwProbe = hw0 + (hw1 - hw0) * state.probe;
        ctx.strokeStyle = t.emerald;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(cx - hwProbe - 8, probeY);
        ctx.lineTo(cx + hwProbe + 8, probeY);
        ctx.stroke();

        // 近远深度标注
        ctx.fillStyle = t.muted;
        ctx.font = '600 10px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`远端 w₁=${state.w1.toFixed(1)} (v=1)`, cx, 12);
        ctx.fillText(`近端 w₀=${state.w0.toFixed(1)} (v=0)`, cx, qH - 4);
        ctx.restore();
      });

      // ===== 下半部：1D 剖面曲线（线性属性 vs 透视属性 vs 线性投影深度） =====
      const px = 54;
      const py = topY + quadZoneH + 42;
      const pw = width - px - 24;
      const ph = height - py - 34;
      plotRect = { x: px, y: py, w: pw, h: ph };

      ctx.save();
      ctx.fillStyle = t.isLight ? '#ffffff' : '#161c28';
      ctx.strokeStyle = t.isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(148, 163, 184, 0.18)';
      ctx.lineWidth = 1;
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeRect(px, py, pw, ph);

      // 水平参考线 0.25 / 0.5 / 0.75
      ctx.strokeStyle = t.grid;
      ctx.fillStyle = t.muted;
      ctx.font = '500 10px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      [0, 0.25, 0.5, 0.75, 1].forEach((val) => {
        const yy = py + ph * (1 - val);
        if (val > 0 && val < 1) {
          ctx.beginPath();
          ctx.moveTo(px, yy);
          ctx.lineTo(px + pw, yy);
          ctx.stroke();
        }
        ctx.fillText(val.toFixed(2), px - 8, yy);
      });

      // X 轴标签
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      [0, 0.25, 0.5, 0.75, 1].forEach((s) => {
        ctx.fillText(`s=${s.toFixed(2)}`, px + pw * s, py + ph + 7);
      });

      // 标题图例
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.font = '600 10.5px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = t.coral;
      ctx.fillText('┄ 屏幕线性 A_lin(s)', px, py - 8);
      ctx.fillStyle = t.cyan;
      ctx.fillText('━ 透视校正 A_persp(s)', px + 146, py - 8);
      ctx.fillStyle = t.emerald;
      ctx.fillText('━ 投影深度 z_ndc(s)（屏幕线性！）', px + 308, py - 8);

      const zNdc0 = zToNdc(state.w0);
      const zNdc1 = zToNdc(state.w1);

      // 1. 屏幕线性属性（珊瑚虚线）
      ctx.strokeStyle = t.coral;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(px, py + ph);
      ctx.lineTo(px + pw, py);
      ctx.stroke();
      ctx.setLineDash([]);

      // 2. 投影深度 z_ndc(s)（严格直线！绿色）
      ctx.strokeStyle = t.emerald;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, py + ph * (1 - zNdc0));
      ctx.lineTo(px + pw, py + ph * (1 - zNdc1));
      ctx.stroke();

      // 3. 透视校正属性 A_persp(s)（青色实曲线）
      ctx.strokeStyle = t.cyan;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const s = i / 120;
        const aPersp = (s / state.w1) / ((1 - s) / state.w0 + s / state.w1);
        const cxPt = px + s * pw;
        const cyPt = py + ph * (1 - aPersp);
        if (i === 0) ctx.moveTo(cxPt, cyPt);
        else ctx.lineTo(cxPt, cyPt);
      }
      ctx.stroke();

      // 探针竖线与三个交点
      const s = state.probe;
      const probeX = px + s * pw;
      const aLin = s;
      const invW = (1 - s) / state.w0 + s / state.w1;
      const wReal = 1 / invW;
      const aPersp = (s / state.w1) / invW;
      const zNdcLin = (1 - s) * zNdc0 + s * zNdc1;
      const zNdcFromRealW = zToNdc(wReal);

      ctx.strokeStyle = t.ink;
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(probeX, py);
      ctx.lineTo(probeX, py + ph);
      ctx.stroke();
      ctx.globalAlpha = 1;

      [
        { y: py + ph * (1 - aLin), color: t.coral },
        { y: py + ph * (1 - aPersp), color: t.cyan },
        { y: py + ph * (1 - zNdcLin), color: t.emerald }
      ].forEach((pt) => {
        ctx.fillStyle = t.bg;
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(probeX, pt.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      ctx.restore();

      // 读数面板
      const err = Math.abs(aPersp - aLin);
      const ratioStr = (state.w1 / state.w0).toFixed(2);
      out.textContent =
        `深度比 w₁/w₀ = ${ratioStr}   采样位置 s = ${s.toFixed(2)}   真实深度 w(s) = ${wReal.toFixed(3)}\n` +
        `属性 v：屏幕线性 = ${aLin.toFixed(3)}   1/w 透视校正 = ${aPersp.toFixed(3)}   误差 |Δv| = ${err.toFixed(3)}\n` +
        `投影深度 z_ndc：屏幕线性 = ${zNdcLin.toFixed(4)}   由真实 w(s) 反算 = ${zNdcFromRealW.toFixed(4)}（完全一致）`;
    }

    window.addEventListener('resize', render);
    window.addEventListener('themechange', render);
    syncPresetActive();
    render();
  }

  initRasterLab();
  initPerspLab();
})();
