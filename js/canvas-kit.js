window.RenderLab = (() => {
  // 立即应用已保存的主题，默认浅色并平滑清理旧临时值
  const rawTheme = localStorage.getItem('render-lab-theme');
  const savedTheme = rawTheme === 'dark' || rawTheme === 'light' ? rawTheme : 'light';
  document.documentElement.dataset.theme = savedTheme;

  function getTheme() {
    const isLight = document.documentElement.dataset.theme !== 'dark';
    return isLight
      ? {
          isLight: true,
          bg: '#f8fafc',
          grid: 'rgba(15, 23, 42, 0.06)',
          axis: 'rgba(15, 23, 42, 0.22)',
          ink: '#0f172a',
          muted: '#475569',
          cyan: '#0284c7',
          coral: '#e11d48',
          emerald: '#059669',
          violet: '#7c3aed',
          amber: '#d97706'
        }
      : {
          isLight: false,
          bg: '#121722',
          grid: 'rgba(148, 163, 184, 0.07)',
          axis: 'rgba(148, 163, 184, 0.22)',
          ink: '#e6eaf0',
          muted: '#94a3b8',
          cyan: '#38bdf8',
          coral: '#fb7185',
          emerald: '#34d399',
          violet: '#a78bfa',
          amber: '#fbbf24'
        };
  }

  function setupHiDPI(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const rect = canvas.getBoundingClientRect();
    const cssW = rect.width || canvas.width || 620;
    const cssH = rect.height || canvas.height || 500;
    const w = Math.round(cssW * dpr);
    const h = Math.round(cssH * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width: cssW, height: cssH };
  }

  function drawGrid(ctx, width, height, origin, scale) {
    const t = getTheme();
    ctx.save();
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = t.grid;
    ctx.lineWidth = 1;
    for (let x = ((origin.x % scale) + scale) % scale; x < width; x += scale) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = ((origin.y % scale) + scale) % scale; y < height; y += scale) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    ctx.strokeStyle = t.axis;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, origin.y);
    ctx.lineTo(width, origin.y);
    ctx.moveTo(origin.x, 0);
    ctx.lineTo(origin.x, height);
    ctx.stroke();
    ctx.restore();
  }

  function drawArrow(ctx, from, to, color, { lineWidth = 2.4, dashed = false, head = 9, glow = false } = {}) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    if (glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
    }
    if (dashed) ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();

    if (len > head + 2) {
      ctx.setLineDash([]);
      const angle = Math.atan2(dy, dx);
      ctx.beginPath();
      ctx.moveTo(to.x, to.y);
      ctx.lineTo(to.x - head * Math.cos(angle - Math.PI / 6), to.y - head * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(to.x - head * Math.cos(angle + Math.PI / 6), to.y - head * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRightAngle(ctx, vertex, dir1, dir2, size = 10, color = '#34d399') {
    const l1 = Math.hypot(dir1.x, dir1.y);
    const l2 = Math.hypot(dir2.x, dir2.y);
    if (l1 < 1e-3 || l2 < 1e-3) return;
    const u1 = { x: (dir1.x / l1) * size, y: (dir1.y / l1) * size };
    const u2 = { x: (dir2.x / l2) * size, y: (dir2.y / l2) * size };
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(vertex.x + u1.x, vertex.y + u1.y);
    ctx.lineTo(vertex.x + u1.x + u2.x, vertex.y + u1.y + u2.y);
    ctx.lineTo(vertex.x + u2.x, vertex.y + u2.y);
    ctx.stroke();
    ctx.restore();
  }

  function drawHandle(ctx, pt, color, label, { hovered = false, active = false } = {}) {
    const t = getTheme();
    ctx.save();
    if (hovered || active) {
      ctx.fillStyle = color;
      ctx.globalAlpha = active ? 0.28 : 0.16;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = t.bg;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (label) {
      ctx.fillStyle = t.ink;
      ctx.font = '600 12px "JetBrains Mono", Consolas, monospace';
      ctx.fillText(label, pt.x + 11, pt.y - 8);
    }
    ctx.restore();
  }

  function bindDragHandles(canvas, getHandles, onMove, onStateChange) {
    let activeId = null;
    let hoveredId = null;

    function getPos(e) {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    function findHit(pos) {
      let best = null;
      let bestDist = 22;
      for (const h of getHandles()) {
        const d = Math.hypot(pos.x - h.x, pos.y - h.y);
        if (d < bestDist) {
          bestDist = d;
          best = h.id;
        }
      }
      return best;
    }

    canvas.addEventListener('pointerdown', (e) => {
      const hit = findHit(getPos(e));
      if (hit) {
        e.preventDefault();
        window.getSelection?.()?.removeAllRanges();
        document.body.classList.add('canvas-dragging');
        activeId = hit;
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing';
        onStateChange?.({ activeId, hoveredId });
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      const pos = getPos(e);
      if (activeId) {
        onMove(activeId, pos);
        return;
      }
      const hit = findHit(pos);
      if (hit !== hoveredId) {
        hoveredId = hit;
        canvas.style.cursor = hoveredId ? 'grab' : 'default';
        onStateChange?.({ activeId, hoveredId });
      }
    });

    const end = () => {
      if (!activeId) return;
      activeId = null;
      document.body.classList.remove('canvas-dragging');
      canvas.style.cursor = hoveredId ? 'grab' : 'default';
      onStateChange?.({ activeId, hoveredId });
    };

    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  function renderSceneGizmo(ctx, width, rotX, rotY, isOrtho = false) {
    const cx = width - 52;
    const cy = 52;
    const arm = 26;

    const rotVec = (v) => {
      const cyA = Math.cos(rotY), syA = Math.sin(rotY);
      const x1 = v.x * cyA - v.z * syA;
      const z1 = v.x * syA + v.z * cyA;
      const cxA = Math.cos(rotX), sxA = Math.sin(rotX);
      const y2 = v.y * cxA - z1 * sxA;
      const z2 = v.y * sxA + z1 * cxA;
      return { x: x1, y: y2, z: z2 };
    };

    const dirs = [
      { id: '+x', v: { x: 1, y: 0, z: 0 }, color: '#fb7185', label: 'x', target: { rotY: -Math.PI / 2, rotX: 0 } },
      { id: '-x', v: { x: -1, y: 0, z: 0 }, color: '#64748b', label: '', target: { rotY: Math.PI / 2, rotX: 0 } },
      { id: '+y', v: { x: 0, y: 1, z: 0 }, color: '#34d399', label: 'y', target: { rotY: 0, rotX: Math.PI / 2 - 0.01 } },
      { id: '-y', v: { x: 0, y: -1, z: 0 }, color: '#64748b', label: '', target: { rotY: 0, rotX: -Math.PI / 2 + 0.01 } },
      { id: '+z', v: { x: 0, y: 0, z: 1 }, color: '#38bdf8', label: 'z', target: { rotY: Math.PI, rotX: 0 } },
      { id: '-z', v: { x: 0, y: 0, z: -1 }, color: '#64748b', label: '', target: { rotY: 0, rotX: 0 } }
    ]
      .map((d) => {
        const r = rotVec(d.v);
        return { ...d, r, sx: cx + r.x * arm, sy: cy - r.y * arm };
      })
      .sort((a, b) => b.r.z - a.r.z);

    ctx.save();
    // 中心小方块背景
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const hits = [];
    // 先画背面的轴，再画中心，再画正面的轴
    const drawArm = (item) => {
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(item.sx, item.sy);
      ctx.stroke();

      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(item.sx, item.sy, 6.2, 0, Math.PI * 2);
      ctx.fill();

      if (item.label) {
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 10px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.label, item.sx, item.sy);
      }
      hits.push({ id: item.id, x: item.sx, y: item.sy, r: 10, target: item.target });
    };

    dirs.filter((d) => d.r.z >= 0).forEach(drawArm);

    // 中心立方体图标
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.2;
    ctx.fillRect(cx - 6, cy - 6, 12, 12);
    ctx.strokeRect(cx - 6, cy - 6, 12, 12);
    hits.push({ id: 'toggle-ortho', x: cx, y: cy, r: 10, target: { rotY: -0.62, rotX: 0.34 } });

    dirs.filter((d) => d.r.z < 0).forEach(drawArm);

    // 底部 Persp / Iso 切换文字
    ctx.fillStyle = isOrtho ? '#38bdf8' : '#94a3b8';
    ctx.font = '600 11px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(isOrtho ? 'Iso' : 'Persp', cx, cy + 50);
    hits.push({ id: 'toggle-ortho', x: cx, y: cy + 50, r: 18, target: { rotY: -0.62, rotX: 0.34 } });
    ctx.restore();

    return hits;
  }

  // 绑定顶栏静态主题切换按钮、左侧目录滚动高亮与正文引用浮窗
  function initUI() {
    let btn = document.querySelector('.top nav .theme-btn');
    if (!btn) {
      const nav = document.querySelector('.top nav');
      if (nav) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'theme-btn';
        nav.appendChild(btn);
      }
    }
    if (btn && !btn.dataset.themeBound) {
      btn.dataset.themeBound = '1';
      btn.addEventListener('click', () => {
        const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.classList.add('theme-switching');
        document.documentElement.dataset.theme = next;
        localStorage.setItem('render-lab-theme', next);
        window.dispatchEvent(new Event('themechange'));
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            document.documentElement.classList.remove('theme-switching');
          });
        });
      });
    }

    const links = Array.from(document.querySelectorAll('.side-toc a[href^="#"]'));
    if (links.length) {
      const targets = links
        .map((a) => ({ a, el: document.querySelector(a.getAttribute('href')) }))
        .filter((item) => item.el);

      function updateActive() {
        let current = targets[0];
        for (const item of targets) {
          if (item.el.getBoundingClientRect().top <= 145) current = item;
        }
        links.forEach((l) => l.classList.remove('active'));
        current?.a.classList.add('active');
      }

      window.addEventListener('scroll', updateActive, { passive: true });
      updateActive();
    }

    // 自动识别正文中的同章与跨章“定义/性质/引理/命题/问题/约定/辨析 X.Y”引用：悬停预览公式 + 点击跳转高亮
    const docMain = document.querySelector('.doc-main');
    if (docMain && !docMain.dataset.refBound) {
      docMain.dataset.refBound = '1';

      const CHAPTER_PAGES = {
        '1': 'vectors.html',
        '2': 'matrix.html',
        '3': 'camera.html',
        '4': 'projection.html',
        '5': 'rasterization.html'
      };

      const CROSS_REF_ANCHORS = {
        '定义 1.1': 'def-dot', '性质 1.2': 'prop-dot', '定义 1.3': 'def-cross', '性质 1.4': 'prop-cross',
        '引理 1.5': 'lemma-cs', '引理 1.6': 'lemma-angle', '引理 1.7': 'lemma-cross-orth',
        '引理 1.8': 'lemma-lagrange', '引理 1.9': 'lemma-triple', '问题 1.10': 'prob-proj',
        '约定 1.11': 'handedness', '问题 1.12': 'prob-camera-basis',
        '定义 2.1': 'def-matrix', '性质 2.2': 'prop-mul', '定义 2.3': 'def-linear',
        '引理 2.4': 'lemma-transpose', '引理 2.5': 'lemma-ortho', '引理 2.6': 'lemma-block',
        '引理 2.7': 'lemma-det', '约定 2.8': 'homogeneous', '问题 2.9': 'normal-matrix',
        '问题 2.10': 'normal-matrix-explicit',
        '定义 3.1': 'convention', '引理 3.2': 'lemma-rot', '引理 3.3': 'lemma-ortho-prod',
        '问题 3.4': 'euler', '辨析 3.5': 'euler-intrinsic', '问题 3.6': 'view-matrix',
        '定义 4.1': 'frustum', '引理 4.2': 'lemma-nonlinear', '问题 4.3': 'xy-solve',
        '问题 4.4': 'depth', '问题 4.5': 'matrix', '辨析 4.6': 'clip-why',
        '定义 5.1': 'def-edge', '定义 5.2': 'def-bary', '引理 5.3': 'lemma-bary',
        '引理 5.4': 'lemma-topleft', '引理 5.5': 'lemma-persp',
        '问题 5.6': 'prob-coverage', '问题 5.7': 'prob-interp'
      };

      const boxMap = new Map();
      docMain.querySelectorAll('.math-box[id]').forEach((box) => {
        const tag = box.querySelector('.math-box-title .tag');
        if (!tag) return;
        const key = tag.textContent.trim().replace(/\s+/g, ' ');
        boxMap.set(key, box);
      });

      const currentFile = (location.pathname.split('/').pop() || '').toLowerCase();
      const remoteCache = new Map();

      function loadRemoteBox(page, key) {
        if (!remoteCache.has(page)) {
          remoteCache.set(
            page,
            fetch(page)
              .then((res) => (res.ok ? res.text() : Promise.reject(new Error('HTTP ' + res.status))))
              .then((html) => {
                const doc = new DOMParser().parseFromString(html, 'text/html');
                const map = new Map();
                doc.querySelectorAll('.math-box[id]').forEach((box) => {
                  const tag = box.querySelector('.math-box-title .tag');
                  if (!tag) return;
                  const k = tag.textContent.trim().replace(/\s+/g, ' ');
                  map.set(k, box);
                });
                return map;
              })
              .catch(() => new Map())
          );
        }
        return remoteCache.get(page).then((map) => map.get(key) || null);
      }

      const refTestRe = /(定义|性质|引理|命题|问题|约定|辨析)\s*(\d+)\.(\d+)/;
      const refGlobalRe = /(定义|性质|引理|命题|问题|约定|辨析)\s*(\d+)\.(\d+)/g;
      const textNodes = [];
      const walker = document.createTreeWalker(docMain, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (!node.nodeValue || !refTestRe.test(node.nodeValue)) continue;
        const parent = node.parentElement;
        if (!parent || parent.closest('.math-box-title, .katex, a, button, script, style, svg, code')) continue;
        textNodes.push(node);
      }

      textNodes.forEach((txt) => {
        const ownBox = txt.parentElement?.closest('.math-box');
        const str = txt.nodeValue;
        let last = 0;
        let changed = false;
        const frag = document.createDocumentFragment();
        for (const m of str.matchAll(refGlobalRe)) {
          const kind = m[1];
          const chap = m[2];
          const num = m[3];
          const key = `${kind} ${chap}.${num}`;
          const localTarget = boxMap.get(key);
          const targetPage = CHAPTER_PAGES[chap];
          const anchorId = localTarget?.id || CROSS_REF_ANCHORS[key];
          if (!anchorId || (!localTarget && !targetPage)) continue;
          if (localTarget && localTarget === ownBox) continue;

          const idx = m.index ?? 0;
          if (idx > last) frag.appendChild(document.createTextNode(str.slice(last, idx)));
          const a = document.createElement('a');
          a.className = 'math-ref';
          a.dataset.refKey = key;
          if (localTarget || targetPage === currentFile) {
            a.href = `#${anchorId}`;
          } else {
            a.href = `${targetPage}#${anchorId}`;
            a.dataset.refPage = targetPage;
            a.dataset.refChap = chap;
          }
          a.textContent = m[0];
          frag.appendChild(a);
          last = idx + m[0].length;
          changed = true;
        }
        if (changed) {
          if (last < str.length) frag.appendChild(document.createTextNode(str.slice(last)));
          txt.parentNode.replaceChild(frag, txt);
        }
      });

      const tooltip = document.createElement('div');
      tooltip.className = 'ref-tooltip';
      tooltip.setAttribute('role', 'tooltip');
      document.body.appendChild(tooltip);

      let hideTimer = null;
      let currentAnchor = null;
      let renderToken = 0;
      const clearHide = () => {
        if (hideTimer) {
          clearTimeout(hideTimer);
          hideTimer = null;
        }
      };
      const scheduleHide = () => {
        clearHide();
        hideTimer = setTimeout(() => {
          tooltip.classList.remove('visible');
          currentAnchor = null;
        }, 150);
      };

      const positionTooltip = (anchor) => {
        const rect = anchor.getBoundingClientRect();
        const tipRect = tooltip.getBoundingClientRect();
        const pad = 12;
        let left = rect.left + rect.width / 2 - tipRect.width / 2;
        left = Math.max(pad, Math.min(window.innerWidth - tipRect.width - pad, left));
        let top = rect.top - tipRect.height - 10;
        if (top < 64) top = rect.bottom + 10;
        if (top + tipRect.height > window.innerHeight - pad) {
          top = Math.max(64, window.innerHeight - tipRect.height - pad);
        }
        tooltip.style.left = `${Math.round(left)}px`;
        tooltip.style.top = `${Math.round(top)}px`;
        tooltip.classList.add('visible');
      };

      const fillTooltipFromBox = (anchor, target, isRemote) => {
        tooltip.className = 'ref-tooltip';
        ['def', 'prop', 'prob', 'note'].forEach((cls) => {
          if (target.classList.contains(cls)) tooltip.classList.add(cls);
        });
        tooltip.innerHTML = '';

        Array.from(target.children).forEach((child) => {
          if (child.matches('.proof-box, .box-usage, svg.diagram-svg')) return;
          const clone = child.cloneNode(true);
          clone.querySelectorAll?.('a.math-ref').forEach((sub) => {
            sub.replaceWith(document.createTextNode(sub.textContent || ''));
          });
          tooltip.appendChild(clone);
        });

        if (isRemote && typeof window.renderMathInElement === 'function') {
          window.renderMathInElement(tooltip, {
            delimiters: [
              { left: '$$', right: '$$', display: true },
              { left: '\\(', right: '\\)', display: false }
            ]
          });
        }

        const foot = document.createElement('div');
        foot.className = 'ref-tip-foot';
        foot.textContent = isRemote
          ? `跨章引用（第 ${anchor.dataset.refChap} 章）· 点击跳转完整证明`
          : '点击跳转到完整证明';
        tooltip.appendChild(foot);
        positionTooltip(anchor);
      };

      const showTooltip = (anchor) => {
        const key = anchor.dataset.refKey;
        const page = anchor.dataset.refPage;
        clearHide();
        currentAnchor = anchor;
        const token = ++renderToken;

        const localTarget = boxMap.get(key);
        if (localTarget) {
          fillTooltipFromBox(anchor, localTarget, false);
          return;
        }
        if (page) {
          loadRemoteBox(page, key).then((remoteBox) => {
            if (token !== renderToken || currentAnchor !== anchor) return;
            if (remoteBox) {
              fillTooltipFromBox(anchor, remoteBox, true);
            } else {
              tooltip.className = 'ref-tooltip';
              tooltip.innerHTML = `<div class="ref-tip-foot" style="border:0;margin:0;padding:0;">点击前往第 ${anchor.dataset.refChap} 章查看 ${key}</div>`;
              positionTooltip(anchor);
            }
          });
        }
      };

      tooltip.addEventListener('mouseenter', clearHide);
      tooltip.addEventListener('mouseleave', scheduleHide);

      docMain.addEventListener('mouseover', (e) => {
        const a = e.target?.closest?.('a.math-ref');
        if (a && a !== currentAnchor) showTooltip(a);
      });
      docMain.addEventListener('mouseout', (e) => {
        const a = e.target?.closest?.('a.math-ref');
        if (a && !a.contains(e.relatedTarget)) scheduleHide();
      });
      docMain.addEventListener('focusin', (e) => {
        const a = e.target?.closest?.('a.math-ref');
        if (a) showTooltip(a);
      });
      docMain.addEventListener('focusout', (e) => {
        const a = e.target?.closest?.('a.math-ref');
        if (a) scheduleHide();
      });
      docMain.addEventListener('click', (e) => {
        const a = e.target?.closest?.('a.math-ref');
        if (!a || a.dataset.refPage) return;
        const target = boxMap.get(a.dataset.refKey);
        if (!target) return;
        e.preventDefault();
        tooltip.classList.remove('visible');
        currentAnchor = null;
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        history.replaceState(null, '', `#${target.id}`);
        target.classList.remove('ref-flash');
        void target.offsetWidth;
        target.classList.add('ref-flash');
        setTimeout(() => target.classList.remove('ref-flash'), 1400);
      });

      window.addEventListener('scroll', () => {
        tooltip.classList.remove('visible');
        currentAnchor = null;
      }, { passive: true });

      // 跨章跳到带 hash 的锚点时，自动给目标卡片闪一下高亮
      if (location.hash) {
        const arrival = document.getElementById(location.hash.slice(1));
        if (arrival?.classList.contains('math-box')) {
          setTimeout(() => {
            arrival.classList.add('ref-flash');
            setTimeout(() => arrival.classList.remove('ref-flash'), 1500);
          }, 120);
        }
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUI);
  } else {
    initUI();
  }

  return { getTheme, setupHiDPI, drawGrid, drawArrow, drawRightAngle, drawHandle, bindDragHandles, renderSceneGizmo };
})();
