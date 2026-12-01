let appData = { titleToId: {}, nodes: [] };
let scale = 0.29, panX = 0, panY = 0;

// Aktive Hauptansicht: 'wissensraum' | 'ist-zustand'
let activeAppView = 'wissensraum';

// Expliziter Ebenen-Zustand im Wissensraum
let viewLevel = 'macro'; // 'macro' | 'meso' | 'micro'
let activeDomainId = null;
let activeTopicId = null;
let activeReaderNodeId = null;
let maxGradeFilter = null; // null = Alle (5-Q2), sonst 5..13
let showAllAdmin = false;

// Sessionfreie, flüchtige Selbstüberprüfung im aktuellen Browser-Zustand (ohne Login/Sessions)
const selfCheckState = new Map(); // nodeId -> 'open' | 'practice' | 'secure'
const expandedCheckIds = new Set();
let statusDomainFilter = 'all';
let statusStateFilter = 'all'; // 'all' | 'open' | 'practice' | 'secure' | 'with-content'

let isAdmin = false;
let ghConfig = null;

const DOMAIN_IDS = new Set(['arithmetik-algebra', 'geometrie', 'analysis', 'stochastik']);

const APPLE_DOMAIN_PALETTES = {
  'arithmetik-algebra': ['#2B6CB0', '#3A7BD5', '#5271D6', '#6D65D4'],
  'geometrie':          ['#1D8A74', '#26967D', '#359E74', '#4BA365'],
  'analysis':           ['#C97A16', '#D4732A', '#D66144', '#CE535B'],
  'stochastik':         ['#7E57C2', '#93559E', '#AA558A', '#BC5A77']
};

const DOMAIN_ROMAN = {
  'arithmetik-algebra': 'Band I',
  'geometrie':          'Band II',
  'analysis':           'Band III',
  'stochastik':         'Band IV'
};

const DOMAIN_WATERMARKS = {
  'arithmetik-algebra': `
    <svg class="book-watermark" viewBox="0 0 160 160" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round">
      <line x1="20" y1="125" x2="142" y2="125"/>
      <line x1="80" y1="18" x2="80" y2="142"/>
      <path d="M 32 32 Q 80 155 128 32"/>
      <circle cx="52" cy="125" r="4.5" fill="currentColor"/>
      <circle cx="108" cy="125" r="4.5" fill="currentColor"/>
    </svg>`,
  'geometrie': `
    <svg class="book-watermark" viewBox="0 0 160 160" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="80" cy="86" r="52"/>
      <polygon points="80,34 128,118 32,118"/>
      <line x1="80" y1="34" x2="80" y2="118" stroke-dasharray="5 5"/>
      <path d="M 66 118 A 14 14 0 0 1 73 106"/>
    </svg>`,
  'analysis': `
    <svg class="book-watermark" viewBox="0 0 160 160" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round">
      <line x1="18" y1="126" x2="144" y2="126"/>
      <line x1="30" y1="18" x2="30" y2="142"/>
      <path d="M 30 112 C 55 36, 95 36, 134 94" fill="currentColor" fill-opacity="0.16"/>
      <path d="M 30 112 C 55 36, 95 36, 134 94"/>
      <line x1="42" y1="34" x2="128" y2="74" stroke-dasharray="6 5"/>
      <circle cx="82" cy="53" r="5" fill="currentColor"/>
    </svg>`,
  'stochastik': `
    <svg class="book-watermark" viewBox="0 0 160 160" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round">
      <line x1="16" y1="128" x2="144" y2="128"/>
      <path d="M 20 126 C 48 126, 56 34, 80 34 C 104 34, 112 126, 140 126" fill="currentColor" fill-opacity="0.16"/>
      <path d="M 20 126 C 48 126, 56 34, 80 34 C 104 34, 112 126, 140 126"/>
      <line x1="80" y1="34" x2="80" y2="128" stroke-dasharray="5 5"/>
    </svg>`
};

const VAULT_STORAGE_KEY = 'mw_encrypted_vault_v1';
const viewport = document.getElementById('viewport');
const world = document.getElementById('world');
const nodesLayer = document.getElementById('nodesLayer');
const edgesSvg = document.getElementById('edges');

function formatGradeBadge(g) {
  if (!g) return 'ab Kl. 5';
  if (g === 11) return 'ab EF';
  if (g === 12) return 'ab Q1';
  if (g === 13) return 'ab Q2';
  return `ab Kl. ${g}`;
}

function getDomainRootId(node, nodeMap) {
  let curr = node;
  const seen = new Set();
  while (curr && curr.parentId && nodeMap.has(curr.parentId) && !seen.has(curr.id)) {
    seen.add(curr.id);
    curr = nodeMap.get(curr.parentId);
  }
  return curr ? curr.id : 'arithmetik-algebra';
}

function computeDepth(node, nodeMap) {
  let d = 1;
  let curr = node;
  const seen = new Set();
  while (curr && curr.parentId && nodeMap.has(curr.parentId) && !seen.has(curr.id)) {
    seen.add(curr.id);
    d += 1;
    curr = nodeMap.get(curr.parentId);
  }
  return d;
}

function enrichNodeHierarchyAndColors() {
  const nodeMap = new Map(appData.nodes.map(n => [n.id, n]));
  appData.nodes.forEach(n => {
    if (DOMAIN_IDS.has(n.id) || n.parentId === null) {
      n.level = 1;
      n.parentId = null;
    }
    if (typeof n.minGrade !== 'number') {
      n.minGrade = n.level === 1 ? 5 : 7;
    }
  });

  appData.nodes.forEach(n => {
    const depth = computeDepth(n, nodeMap);
    n.depth = depth;
    const rootId = getDomainRootId(n, nodeMap);
    const palette = APPLE_DOMAIN_PALETTES[rootId] || APPLE_DOMAIN_PALETTES['arithmetik-algebra'];
    const dIdx = Math.min(palette.length - 1, Math.max(0, depth - 1));
    const pIdx = Math.max(0, dIdx - 1);
    n.color = palette[dIdx];
    n.parentColor = palette[pIdx];
  });
}

function isNodeAllowedByGrade(node) {
  if (maxGradeFilter === null) return true;
  return (node.minGrade || 5) <= maxGradeFilter;
}

async function loadNodesData() {
  const candidates = ['data/nodes.json', 'nodes.json', 'nodes_3.json'];
  for (const path of candidates) {
    try {
      const res = await fetch(path + '?v=' + Date.now());
      if (!res.ok) continue;
      const parsed = await res.json();
      if (parsed && Array.isArray(parsed.nodes)) {
        appData = parsed;
        appData.titleToId = appData.titleToId || {};
        enrichNodeHierarchyAndColors();
        return;
      }
    } catch (_) {
      // Nächsten Pfad prüfen
    }
  }
  showToast('Hinweis: JSON-Datenbasis konnte nicht geladen werden.');
}

async function init() {
  await loadNodesData();
  restoreAdminSession();
  buildDomainNav();
  renderAll();
  setupSearch();
  focusOverview();
  syncViewGlider();
}

/* =========================================================================
   ELEGANTE UMSCHALTFUNKTION ZWISCHEN BEIDEN ANSICHTEN
   ========================================================================= */
function syncViewGlider() {
  const glider = document.getElementById('viewSwitchGlider');
  const btnW = document.getElementById('btnViewWissensraum');
  const btnI = document.getElementById('btnViewSkilltree');
  if (!glider || !btnW || !btnI) return;

  const activeBtn = activeAppView === 'skilltree' ? btnI : btnW;
  glider.style.width = activeBtn.offsetWidth + 'px';
  glider.style.transform = `translateX(${activeBtn.offsetLeft - 3}px)`;

  btnW.classList.toggle('active', activeAppView === 'wissensraum');
  btnI.classList.toggle('active', activeAppView === 'skilltree');
  btnW.setAttribute('aria-selected', String(activeAppView === 'wissensraum'));
  btnI.setAttribute('aria-selected', String(activeAppView === 'skilltree'));
}

function switchAppView(targetView) {
  if (targetView !== 'wissensraum' && targetView !== 'skilltree') return;
  activeAppView = targetView;
  document.body.setAttribute('data-view', targetView);

  const stView = document.getElementById('skilltreeView');
  if (targetView === 'skilltree') {
    if (stView) stView.classList.remove('hidden');
    renderSkilltreeView(!stHasInitializedCamera);
  } else {
    if (stView) stView.classList.add('hidden');
    updateTransform();
    updateHudContext();
  }
  syncViewGlider();
}

function handleBrandClick() {
  if (activeAppView === 'skilltree') {
    skilltreeDomainFilter = 'all';
    selectedSkillId = null;
    renderSkilltreeView(true);
  } else {
    focusOverview();
  }
}

window.addEventListener('resize', () => {
  syncInfiniteGrid();
  syncViewGlider();
  if (activeAppView === 'skilltree') syncStInfiniteGrid();
});

/* =========================================================================
   STUFENFILTER & NAVIGATION
   ========================================================================= */
function setGradeFilter(val) {
  maxGradeFilter = val === 'all' ? null : parseInt(val, 10);
  const wrap = document.getElementById('gradeFilterWrap');
  if (wrap) wrap.classList.toggle('active-filter', maxGradeFilter !== null);

  if (activeTopicId) {
    const top = appData.nodes.find(n => n.id === activeTopicId);
    if (top && !isNodeAllowedByGrade(top)) {
      activeTopicId = null;
      const dom = appData.nodes.find(n => n.id === activeDomainId);
      if (dom && isNodeAllowedByGrade(dom)) {
        selectDomain(dom.id, true);
      } else {
        focusOverview();
      }
      renderAll();
      if (activeAppView === 'skilltree') renderSkilltreeView();
      return;
    }
  }
  if (activeDomainId) {
    const dom = appData.nodes.find(n => n.id === activeDomainId);
    if (dom && !isNodeAllowedByGrade(dom)) {
      focusOverview();
      renderAll();
      if (activeAppView === 'skilltree') renderSkilltreeView();
      return;
    }
  }

  renderAll();
  if (activeAppView === 'skilltree') renderSkilltreeView();
  if (maxGradeFilter !== null) {
    showToast(`Stufenfilter: Bis ${val === '11' ? 'EF' : val === '12' ? 'Q1' : val === '13' ? 'Q2' : 'Klasse ' + val}`);
  }
}

function buildDomainNav() {
  const nav = document.getElementById('domainNav');
  nav.innerHTML = `<button class="crumb-btn" id="crumb-overview" onclick="focusOverview()">Übersicht</button>`;
  appData.nodes.filter(n => n.level === 1 && isNodeAllowedByGrade(n)).forEach(d => {
    const btn = document.createElement('button');
    btn.className = 'crumb-btn';
    btn.id = 'crumb-' + d.id;
    btn.textContent = d.title;
    btn.style.color = d.color;
    btn.onclick = () => selectDomain(d.id);
    nav.appendChild(btn);
  });

  if (viewLevel === 'micro' && activeTopicId) {
    const top = appData.nodes.find(n => n.id === activeTopicId);
    if (top) {
      const sep = document.createElement('span');
      sep.className = 'crumb-sep';
      sep.textContent = '›';
      nav.appendChild(sep);

      const topBtn = document.createElement('button');
      topBtn.className = 'crumb-btn crumb-topic active';
      topBtn.textContent = `${top.title} ✕`;
      topBtn.title = 'Erneut klicken, um das Thema abzuwählen';
      topBtn.style.color = top.color;
      topBtn.onclick = () => selectTopic(top.id);
      nav.appendChild(topBtn);
    }
  }
}

function createSafePreview(rawText, maxChars) {
  if (!rawText) return { text: '', wasTruncated: false };
  const clean = rawText.trim();
  if (clean.length <= maxChars) return { text: clean, wasTruncated: false };

  const protectedRanges = [];
  const tokenRegex = /(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$|\[\[[^\]]+?\]\])/g;
  let m;
  while ((m = tokenRegex.exec(clean)) !== null) {
    protectedRanges.push([m.index, m.index + m[0].length]);
  }

  let cut = maxChars;
  for (const [start, end] of protectedRanges) {
    if (cut > start && cut < end) {
      cut = (end <= maxChars + 85) ? end : start;
      break;
    }
  }

  if (cut < 40) cut = maxChars;
  const sub = clean.slice(0, cut);
  const lastSpace = sub.lastIndexOf(' ');
  const finalSlice = (lastSpace > 45 && cut < clean.length) ? sub.slice(0, lastSpace) : sub;
  return {
    text: finalSlice.trim() + (finalSlice.trim().length < clean.length ? ' …' : ''),
    wasTruncated: finalSlice.trim().length < clean.length
  };
}

function formatWikiText(rawText, previewLimit = null) {
  if (!rawText) return '';
  let text = rawText.trim();
  if (previewLimit !== null) {
    text = createSafePreview(text, previewLimit).text;
  }
  text = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  text = text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, label, target) => {
    const destTitle = (target || label).trim();
    const targetId = appData.titleToId[destTitle];
    if (targetId) {
      return `<button class="wiki-jump" onclick="event.stopPropagation(); jumpToNode('${targetId}')">${label.trim()}</button>`;
    }
    return `<strong>${label.trim()}</strong>`;
  });
  return text.split(/\n\n+/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
}

function renderMath(el) {
  if (window.renderMathInElement) {
    renderMathInElement(el, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false }
      ],
      throwOnError: false
    });
  }
}

function buildBezierPath(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const cx1 = x1 + dx * 0.45;
  const cy1 = y1 + dy * 0.08;
  const cx2 = x2 - dx * 0.45;
  const cy2 = y2 - dy * 0.08;
  return `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`;
}

function hasReadableContent(node) {
  const hasText = Boolean(node.text && node.text.trim().length > 0);
  const hasMedia = Boolean(node.media && node.media.length > 0);
  return hasText || hasMedia;
}

function stripWikiMarkup(raw) {
  if (!raw) return '';
  return raw
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, label) => label.trim())
    .replace(/\s+/g, ' ')
    .trim();
}

function renderAll() {
  enrichNodeHierarchyAndColors();
  nodesLayer.innerHTML = '';
  const nodeMap = new Map(appData.nodes.map(n => [n.id, n]));

  appData.nodes.forEach(n => {
    const el = document.createElement('div');
    el.className = `node level-${n.level} depth-${n.depth || n.level}`;
    el.id = 'el-' + n.id;
    el.style.left = n.x + 'px';
    el.style.top = n.y + 'px';
    el.style.setProperty('--node-color', n.color || '#2B6CB0');
    el.style.setProperty('--parent-color', n.parentColor || n.color || '#2B6CB0');

    const editBtn = `<button class="node-edit-btn" onclick="event.stopPropagation(); openNodeEditor('${n.id}')">✎</button>`;
    const gradeBadge = `<span class="grade-tag">${formatGradeBadge(n.minGrade)}</span>`;

    if (n.level === 1) {
      el.classList.add('book-node');
      const roman = DOMAIN_ROMAN[n.id] || n.tag || 'Band';
      const watermark = DOMAIN_WATERMARKS[n.id] || '';
      const plainDesc = stripWikiMarkup(n.text || '');
      const shortDesc = plainDesc.length > 138 ? plainDesc.slice(0, 134).trim() + ' …' : plainDesc;

      const chapters = appData.nodes
        .filter(ch => ch.level === 2 && ch.parentId === n.id && isNodeAllowedByGrade(ch))
        .sort((a, b) => (a.minGrade || 5) - (b.minGrade || 5) || a.title.localeCompare(b.title));

      const blockCount = appData.nodes.filter(
        b => b.level >= 3 && getDomainRootId(b, nodeMap) === n.id && isNodeAllowedByGrade(b)
      ).length;

      const tocRows = chapters.map((ch, idx) => {
        const num = String(idx + 1).padStart(2, '0');
        return `
          <button type="button" class="book-chapter-row" onclick="event.stopPropagation(); if(!isAdmin) selectTopic('${ch.id}')">
            <span class="book-chapter-left">
              <span class="book-chapter-num">${num}</span>
              <span class="book-chapter-title">${ch.title}</span>
            </span>
            <span class="book-chapter-arrow">›</span>
          </button>
        `;
      }).join('');

      el.innerHTML = `
        <div class="book-spine"><span class="book-spine-roman">${roman}</span></div>
        <div class="book-pages-edge"></div>
        <div class="book-ribbon"></div>
        ${watermark}
        ${editBtn}
        <div class="book-top-row">
          <span class="book-tag-pill">${n.tag || roman}</span>
          <span class="book-grade-pill">${formatGradeBadge(n.minGrade)}</span>
        </div>
        <h2>${n.title}</h2>
        ${shortDesc ? `<p class="book-desc">${shortDesc}</p>` : ''}
        <div class="book-toc">
          <div class="book-toc-header">Inhaltsverzeichnis · ${chapters.length} Kapitel</div>
          <div class="book-toc-list">
            ${tocRows || '<div style="font-size:1.6rem; color:var(--text-tertiary);">Keine Kapitel in dieser Stufe</div>'}
          </div>
        </div>
        <div class="book-footer">
          <span class="book-stats">${blockCount} Lernbausteine</span>
          <span class="book-open-cta">Band aufschlagen →</span>
        </div>
      `;
      el.onclick = () => { if (!isAdmin) selectDomain(n.id); };
    } else if (n.level === 2) {
      const previewHtml = n.text
        ? formatWikiText(n.text, 130)
        : `<p>Themenbereich öffnen</p>`;

      const footerButtons = [];
      if (n.text && n.text.trim()) {
        footerButtons.push(`<button class="chip read-more" onclick="event.stopPropagation(); openNodeReader('${n.id}')">Inhalt lesen</button>`);
      }
      (n.media || []).forEach((m, idx) => {
        const icon = m.type === 'ggb' ? '⬡' : '▶';
        footerButtons.push(`<button class="chip ${m.type}" onclick="event.stopPropagation(); openNodeReader('${n.id}', ${idx})">${icon} ${m.label}</button>`);
      });

      el.innerHTML = `
        ${editBtn}
        <div class="card-meta-row"><span class="domain-badge">${n.domain || ''}</span>${gradeBadge}</div>
        <h3>${n.title}</h3>
        <div class="card-preview-text">${previewHtml}</div>
        <div class="card-footer">${footerButtons.join('')}</div>
      `;
      el.onclick = () => { if (!isAdmin) selectTopic(n.id); };
    } else {
      const hasContent = hasReadableContent(n);
      const bodyHtml = formatWikiText(n.text, 230);
      const footerButtons = [];

      if (n.text && n.text.trim()) {
        footerButtons.push(`<button class="chip read-more" onclick="event.stopPropagation(); openNodeReader('${n.id}')">Vollständig lesen</button>`);
      }
      (n.media || []).forEach((m, idx) => {
        const icon = m.type === 'ggb' ? '⬡' : '▶';
        footerButtons.push(`<button class="chip ${m.type}" onclick="event.stopPropagation(); openNodeReader('${n.id}', ${idx})">${icon} ${m.label}</button>`);
      });

      const emptyHint = !hasContent ? `<div class="node-empty-hint">Inhalt folgt</div>` : '';
      el.innerHTML = `
        ${editBtn}
        <div class="card-meta-row"><span class="domain-badge">${n.domain || ''}</span>${gradeBadge}</div>
        <h4>${n.title}</h4>
        ${emptyHint}
        <div class="node-body-text">${bodyHtml}</div>
        <div class="card-footer">${footerButtons.join('')}</div>
      `;
      el.onclick = () => {
        if (isAdmin) return;
        if (hasContent) {
          openNodeReader(n.id);
        }
      };
    }

    el.addEventListener('mouseenter', () => toggleChildFlows(n.id, true));
    el.addEventListener('mouseleave', () => toggleChildFlows(n.id, false));
    attachAdminDrag(el, n);
    nodesLayer.appendChild(el);
  });

  drawEdges(nodeMap);
  renderMath(nodesLayer);
  applyVisibilityFilter();
  if (activeAppView === 'skilltree') renderSkilltreeView();
}

function drawEdges(nodeMap) {
  edgesSvg.innerHTML = '';
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  edgesSvg.appendChild(defs);

  appData.nodes.forEach(n => {
    if (!n.parentId || !nodeMap.has(n.parentId)) return;
    const p = nodeMap.get(n.parentId);
    const x1 = p.x + 6000, y1 = p.y + 6000;
    const x2 = n.x + 6000, y2 = n.y + 6000;
    const d = buildBezierPath(x1, y1, x2, y2);

    const gradId = `grad-${p.id}-${n.id}`;
    const grad = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
    grad.setAttribute('id', gradId);
    grad.setAttribute('gradientUnits', 'userSpaceOnUse');
    grad.setAttribute('x1', x1);
    grad.setAttribute('y1', y1);
    grad.setAttribute('x2', x2);
    grad.setAttribute('y2', y2);

    const stop1 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
    stop1.setAttribute('offset', '0%');
    stop1.setAttribute('stop-color', p.color || '#2B6CB0');
    const stop2 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
    stop2.setAttribute('offset', '100%');
    stop2.setAttribute('stop-color', n.color || '#2B6CB0');
    grad.appendChild(stop1);
    grad.appendChild(stop2);
    defs.appendChild(grad);

    const base = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    base.setAttribute('d', d);
    base.setAttribute('class', 'edge-path');
    base.dataset.from = n.parentId;
    base.dataset.to = n.id;
    base.setAttribute('stroke', `url(#${gradId})`);
    base.setAttribute('stroke-opacity', '0.42');
    base.setAttribute('stroke-width', n.level === 2 ? '2.4' : '2');
    edgesSvg.appendChild(base);

    const flow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    flow.setAttribute('d', d);
    flow.setAttribute('class', 'edge-flow');
    flow.dataset.from = n.parentId;
    flow.dataset.to = n.id;
    flow.setAttribute('data-parent', n.parentId);
    flow.setAttribute('stroke', n.color || '#2B6CB0');
    flow.setAttribute('stroke-width', n.level === 2 ? '3.2' : '2.6');
    edgesSvg.appendChild(flow);
  });
}

function toggleChildFlows(parentId, active) {
  document.querySelectorAll(`.edge-flow[data-parent="${parentId}"]`).forEach(p => {
    if (!p.classList.contains('edge-hidden')) {
      p.classList.toggle('active', active);
    }
  });
}

function getAncestors(nodeId) {
  const chain = new Set();
  const nodeMap = new Map(appData.nodes.map(n => [n.id, n]));
  let curr = nodeMap.get(nodeId);
  while (curr) {
    chain.add(curr.id);
    curr = curr.parentId ? nodeMap.get(curr.parentId) : null;
  }
  return chain;
}

function getLevel2Ancestor(nodeId) {
  const nodeMap = new Map(appData.nodes.map(n => [n.id, n]));
  let curr = nodeMap.get(nodeId);
  while (curr) {
    if (curr.level === 2) return curr;
    curr = curr.parentId ? nodeMap.get(curr.parentId) : null;
  }
  return null;
}

function getLevel1Ancestor(nodeId) {
  const nodeMap = new Map(appData.nodes.map(n => [n.id, n]));
  let curr = nodeMap.get(nodeId);
  while (curr) {
    if (curr.level === 1) return curr;
    curr = curr.parentId ? nodeMap.get(curr.parentId) : null;
  }
  return null;
}

function applyVisibilityFilter() {
  document.body.setAttribute('data-zoom', viewLevel);
  const visibleIds = new Set();

  if (showAllAdmin && isAdmin) {
    appData.nodes.forEach(n => {
      if (isNodeAllowedByGrade(n)) visibleIds.add(n.id);
    });
  } else if (viewLevel === 'macro') {
    appData.nodes.filter(n => n.level === 1 && isNodeAllowedByGrade(n)).forEach(n => visibleIds.add(n.id));
  } else if (viewLevel === 'meso' && activeDomainId) {
    appData.nodes
      .filter(n => n.level === 2 && n.parentId === activeDomainId && isNodeAllowedByGrade(n))
      .forEach(n => visibleIds.add(n.id));
  } else if (viewLevel === 'micro' && activeTopicId) {
    const topic = appData.nodes.find(n => n.id === activeTopicId && isNodeAllowedByGrade(n));
    if (topic) {
      activeDomainId = topic.parentId;
      visibleIds.add(topic.id);
      appData.nodes.forEach(n => {
        if (n.level === 3 && getAncestors(n.id).has(topic.id) && isNodeAllowedByGrade(n)) {
          visibleIds.add(n.id);
        }
      });
    }
  }

  appData.nodes.forEach(n => {
    const el = document.getElementById('el-' + n.id);
    if (!el) return;
    const isVis = visibleIds.has(n.id);
    el.classList.toggle('node-hidden', !isVis);
    el.classList.toggle('active-anchor', viewLevel === 'micro' && n.id === activeTopicId);
  });

  document.querySelectorAll('.edge-path, .edge-flow').forEach(path => {
    const bothVisible = visibleIds.has(path.dataset.from) && visibleIds.has(path.dataset.to);
    path.classList.toggle('edge-hidden', !bothVisible);
  });

  buildDomainNav();
  updateHudContext();
}

function updateHudContext() {
  const indicator = document.getElementById('zoom-indicator');
  const brandDot = document.getElementById('brandDot');

  document.querySelectorAll('.crumb-btn').forEach(b => b.classList.remove('active'));

  if (viewLevel === 'macro') {
    indicator.textContent = 'Bücherübersicht';
    indicator.style.color = 'var(--text-secondary)';
    brandDot.style.background = '#2B6CB0';
    brandDot.style.boxShadow = '0 0 10px rgba(43, 108, 176, 0.45)';
    const ov = document.getElementById('crumb-overview');
    if (ov) ov.classList.add('active');
  } else {
    const dom = appData.nodes.find(n => n.id === activeDomainId);
    const top = appData.nodes.find(n => n.id === activeTopicId);
    const activeNode = (viewLevel === 'micro' && top) ? top : dom;
    const col = activeNode ? activeNode.color : '#2B6CB0';

    brandDot.style.background = col;
    brandDot.style.boxShadow = `0 0 10px ${col}`;
    indicator.style.color = col;

    if (dom) {
      const cb = document.getElementById('crumb-' + dom.id);
      if (cb) cb.classList.add('active');
    }

    if (viewLevel === 'meso') {
      indicator.textContent = dom ? dom.title : 'Themengebiete';
    } else {
      indicator.textContent = top ? `${dom ? dom.title + ' › ' : ''}${top.title}` : 'Lernbausteine';
    }
  }
}

function syncInfiniteGrid() {
  const major = Math.max(28, 140 * scale);
  const minor = major / 5;
  const cx = viewport.clientWidth / 2 + panX;
  const cy = viewport.clientHeight / 2 + panY;
  viewport.style.backgroundSize = `${major}px ${major}px, ${minor}px ${minor}px`;
  viewport.style.backgroundPosition = `${cx}px ${cy}px, ${cx}px ${cy}px`;
}

function updateTransform() {
  world.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
  syncInfiniteGrid();
}

function focusAt(worldX, worldY, targetScale, screenOffsetY = 0) {
  scale = targetScale;
  panX = -worldX * scale;
  panY = -worldY * scale + screenOffsetY;
  updateTransform();
  applyVisibilityFilter();
}

function focusOverview() {
  if (activeAppView === 'skilltree') {
    focusSkilltreeOverview();
    return;
  }
  viewLevel = 'macro';
  activeDomainId = null;
  activeTopicId = null;

  const books = appData.nodes.filter(n => n.level === 1 && isNodeAllowedByGrade(n));
  if (books.length === 0) {
    focusAt(0, 0, 0.28, 26);
    return;
  }

  const halfBookW = 490;
  const halfBookH = 580;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  books.forEach(b => {
    minX = Math.min(minX, b.x - halfBookW);
    maxX = Math.max(maxX, b.x + halfBookW);
    minY = Math.min(minY, b.y - halfBookH);
    maxY = Math.max(maxY, b.y + halfBookH);
  });

  const worldW = Math.max(1000, maxX - minX);
  const worldH = Math.max(1000, maxY - minY);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const hudHeight = document.querySelector('.hud-top')?.offsetHeight || 68;
  const availW = Math.max(320, viewport.clientWidth - 64);
  const availH = Math.max(320, viewport.clientHeight - hudHeight - 52);
  const fitScale = Math.min(0.45, Math.max(0.18, Math.min(availW / worldW, availH / worldH)));

  focusAt(centerX, centerY, fitScale, hudHeight * 0.42);
}

function selectDomain(domainId, forceSelect = false) {
  if (!forceSelect && viewLevel === 'meso' && activeDomainId === domainId) {
    focusOverview();
    return;
  }
  const d = appData.nodes.find(n => n.id === domainId);
  if (!d) return;
  viewLevel = 'meso';
  activeDomainId = d.id;
  activeTopicId = null;
  focusAt(d.x, d.y, 0.72, 20);
}

function selectTopic(topicId, forceSelect = false) {
  if (!forceSelect && viewLevel === 'micro' && activeTopicId === topicId) {
    const parentDomId = activeDomainId;
    if (parentDomId) {
      selectDomain(parentDomId, true);
    } else {
      focusOverview();
    }
    return;
  }
  const t = appData.nodes.find(n => n.id === topicId);
  if (!t) return;
  viewLevel = 'micro';
  activeTopicId = t.id;
  activeDomainId = t.parentId;
  focusAt(t.x + 280, t.y, 0.95, 16);
}

function jumpToNode(nodeId) {
  closeModal('mediaModal');
  const n = appData.nodes.find(item => item.id === nodeId);
  if (!n) return;
  if (!isNodeAllowedByGrade(n)) {
    maxGradeFilter = null;
    const sel = document.getElementById('gradeSelect');
    if (sel) sel.value = 'all';
    const wrap = document.getElementById('gradeFilterWrap');
    if (wrap) wrap.classList.remove('active-filter');
    renderAll();
  }

  if (activeAppView === 'skilltree') {
    const target = appData.nodes.find(x => x.id === nodeId);
    if (target && skilltreeLevelFilter !== 'all' && (target.minGrade || 5) > skilltreeLevelFilter) {
      skilltreeLevelFilter = Math.min(13, target.minGrade || 5);
    }
    selectedSkillId = nodeId;
    renderSkilltreeView(false);
    focusSkilltreeNode(nodeId, 0.85);
    return;
  } if (false) {
    statusDomainFilter = 'all';
    statusStateFilter = 'all';
    if (n.level >= 3) expandedCheckIds.add(n.id);
    renderSkilltreeView();
    const rowEl = document.getElementById('status-item-' + n.id);
    if (rowEl) {
      rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      rowEl.classList.add('highlight-pulse');
      setTimeout(() => rowEl.classList.remove('highlight-pulse'), 1500);
    }
    return;
  }

  if (n.level === 1) {
    selectDomain(n.id, true);
  } else if (n.level === 2) {
    selectTopic(n.id, true);
  } else {
    const top = getLevel2Ancestor(n.id);
    const dom = getLevel1Ancestor(n.id);
    viewLevel = 'micro';
    if (top) activeTopicId = top.id;
    if (dom) activeDomainId = dom.id;
    focusAt(n.x, n.y, 1.05, 16);
  }
  setTimeout(() => {
    const el = document.getElementById('el-' + n.id);
    if (el) {
      el.style.boxShadow = `0 0 0 2.5px ${n.color || '#2B6CB0'}, 0 20px 44px rgba(24,28,38,0.16)`;
      setTimeout(() => { el.style.boxShadow = ''; }, 1400);
    }
  }, 120);
}

function zoomAroundScreenPoint(factor, screenX, screenY) {
  const nextScale = Math.min(2.6, Math.max(0.16, scale * factor));
  if (nextScale === scale) return;

  const halfW = viewport.clientWidth / 2;
  const halfH = viewport.clientHeight / 2;
  const offsetX = screenX - halfW;
  const offsetY = screenY - halfH;

  const worldX = (offsetX - panX) / scale;
  const worldY = (offsetY - panY) / scale;

  scale = nextScale;
  panX = offsetX - worldX * scale;
  panY = offsetY - worldY * scale;
  updateTransform();
}

function stepZoom(factor) {
  if (activeAppView === 'skilltree') {
    const stVp = document.getElementById('stViewport');
    if (stVp) stZoomAroundScreenPoint(factor, stVp.clientWidth / 2, stVp.clientHeight / 2);
    return;
  }
  zoomAroundScreenPoint(factor, viewport.clientWidth / 2, viewport.clientHeight / 2);
}

// MAUS- UND TOUCH-NAVIGATION
viewport.addEventListener('wheel', e => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.12 : 0.89;
  zoomAroundScreenPoint(factor, e.clientX, e.clientY);
}, { passive: false });

let isPanning = false, startX = 0, startY = 0;
viewport.addEventListener('mousedown', e => {
  if (e.target.closest('.node')) return;
  isPanning = true;
  world.classList.add('dragging');
  startX = e.clientX - panX;
  startY = e.clientY - panY;
});
window.addEventListener('mousemove', e => {
  if (!isPanning) return;
  panX = e.clientX - startX;
  panY = e.clientY - startY;
  updateTransform();
});
window.addEventListener('mouseup', () => {
  isPanning = false;
  world.classList.remove('dragging');
});

let touchMode = null;
let lastTouchX = 0, lastTouchY = 0;
let lastPinchDist = 0;

function getTouchDistance(t1, t2) {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}
function getTouchMidpoint(t1, t2) {
  return { x: (t1.clientX + t2.clientX) / 2, y: (t1.clientY + t2.clientY) / 2 };
}

viewport.addEventListener('touchstart', e => {
  if (e.touches.length === 2) {
    e.preventDefault();
    touchMode = 'pinch';
    world.classList.add('dragging');
    lastPinchDist = getTouchDistance(e.touches[0], e.touches[1]);
    const mid = getTouchMidpoint(e.touches[0], e.touches[1]);
    lastTouchX = mid.x;
    lastTouchY = mid.y;
  } else if (e.touches.length === 1 && !e.target.closest('.node')) {
    touchMode = 'pan';
    world.classList.add('dragging');
    lastTouchX = e.touches[0].clientX;
    lastTouchY = e.touches[0].clientY;
  }
}, { passive: false });

viewport.addEventListener('touchmove', e => {
  if (touchMode === 'pinch' && e.touches.length === 2) {
    e.preventDefault();
    const dist = getTouchDistance(e.touches[0], e.touches[1]);
    const mid = getTouchMidpoint(e.touches[0], e.touches[1]);
    if (lastPinchDist > 0) {
      const factor = dist / lastPinchDist;
      panX += (mid.x - lastTouchX);
      panY += (mid.y - lastTouchY);
      zoomAroundScreenPoint(factor, mid.x, mid.y);
    }
    lastPinchDist = dist;
    lastTouchX = mid.x;
    lastTouchY = mid.y;
  } else if (touchMode === 'pan' && e.touches.length === 1) {
    e.preventDefault();
    const tx = e.touches[0].clientX;
    const ty = e.touches[0].clientY;
    panX += (tx - lastTouchX);
    panY += (ty - lastTouchY);
    lastTouchX = tx;
    lastTouchY = ty;
    updateTransform();
  }
}, { passive: false });

viewport.addEventListener('touchend', e => {
  if (e.touches.length === 0) {
    touchMode = null;
    world.classList.remove('dragging');
  } else if (e.touches.length === 1) {
    touchMode = 'pan';
    lastTouchX = e.touches[0].clientX;
    lastTouchY = e.touches[0].clientY;
  }
});

// Search
function setupSearch() {
  const input = document.getElementById('searchInput');
  const box = document.getElementById('searchResults');
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { box.classList.remove('open'); return; }
    const hits = appData.nodes.filter(n =>
      isNodeAllowedByGrade(n) &&
      (n.title.toLowerCase().includes(q) || (n.text && n.text.toLowerCase().includes(q)))
    ).slice(0, 12);
    box.innerHTML = hits.map(h =>
      `<div class="search-item" onclick="jumpToNode('${h.id}'); document.getElementById('searchResults').classList.remove('open');">
        <span>${h.title}</span><span class="search-domain" style="color:${h.color || '#525866'}">${h.domain || ''} · ${formatGradeBadge(h.minGrade)}</span>
      </div>`
    ).join('');
    box.classList.toggle('open', hits.length > 0);
  });
}

// EDITORIAL READER SHEET
function renderMediaEmbedHtml(m) {
  if (m.type === 'ggb') {
    const ggbId = extractGeoGebraId(m.ggbId || m.url || '');
    return `<iframe src="https://www.geogebra.org/material/iframe/id/${ggbId}/width/860/height/500/border/F4F2ED/sfsb/true/smb/false/stb/false/stbh/false/ai/false/asb/false/sri/true/rc/false/ld/false/sdz/true/ctl/false" allowfullscreen></iframe>`;
  }
  const ytId = extractYouTubeId(m.url || '');
  if (ytId) {
    return `<iframe src="https://www.youtube-nocookie.com/embed/${ytId}" allowfullscreen></iframe>`;
  }
  if (m.url) {
    return `<video src="${m.url}" controls autoplay></video>`;
  }
  return `<p style="padding:24px; color:var(--text-secondary);">Keine Medien-URL hinterlegt.</p>`;
}

function switchReaderMedia(nodeId, mediaIdx) {
  const n = appData.nodes.find(item => item.id === nodeId);
  if (!n || !n.media || !n.media[mediaIdx]) return;
  const box = document.getElementById('readerEmbedBox');
  if (box) box.innerHTML = renderMediaEmbedHtml(n.media[mediaIdx]);
  document.querySelectorAll('#readerMediaTabs .chip').forEach((btn, idx) => {
    btn.style.outline = idx === mediaIdx ? '2px solid rgba(24,28,38,0.28)' : 'none';
  });
}

function openNodeReader(nodeId, initialMediaIdx = null) {
  const n = appData.nodes.find(item => item.id === nodeId);
  if (!n) return;
  activeReaderNodeId = n.id;

  const badgeEl = document.getElementById('m-badge');
  const gradeEl = document.getElementById('m-grade');
  const titleEl = document.getElementById('m-title');
  const editShortcut = document.getElementById('m-edit-shortcut');
  const body = document.getElementById('m-body');

  const levelLabel = n.level === 1 ? 'Hauptgebiet' : (n.level === 2 ? 'Themengebiet' : 'Lernbaustein');
  badgeEl.textContent = `${n.domain || levelLabel} · ${levelLabel}`;
  badgeEl.style.color = n.color || '#2B6CB0';
  gradeEl.textContent = formatGradeBadge(n.minGrade);
  titleEl.textContent = n.title;
  editShortcut.classList.toggle('hidden', !isAdmin);

  const sections = [];
  if (n.text && n.text.trim()) {
    sections.push(`<div class="reader-prose">${formatWikiText(n.text, null)}</div>`);
  }

  const mediaList = n.media || [];
  if (mediaList.length > 0) {
    const activeIdx = initialMediaIdx !== null ? initialMediaIdx : 0;
    const tabsHtml = mediaList.map((m, idx) => {
      const icon = m.type === 'ggb' ? '⬡' : '▶';
      const outline = idx === activeIdx ? 'style="outline: 2px solid rgba(24,28,38,0.28);"' : '';
      return `<button class="chip ${m.type}" ${outline} onclick="switchReaderMedia('${n.id}', ${idx})">${icon} ${m.label}</button>`;
    }).join('');
    sections.push(`
      <div class="reader-media-tabs" id="readerMediaTabs">${tabsHtml}</div>
      <div class="reader-embed-box" id="readerEmbedBox">${renderMediaEmbedHtml(mediaList[activeIdx])}</div>
    `);
  }

  const directChildren = appData.nodes.filter(ch => ch.parentId === n.id && isNodeAllowedByGrade(ch));
  if (directChildren.length > 0) {
    const pills = directChildren.map(ch => `
      <button class="reader-child-pill" onclick="openChildFromReader('${ch.id}')">
        <span>${ch.title}</span>
        <span style="color:${ch.color || '#525866'}; font-size:0.75rem;">${hasReadableContent(ch) ? 'Öffnen ›' : '›'}</span>
      </button>
    `).join('');
    sections.push(`
      <div class="reader-children-section">
        <div class="reader-children-title">Zugehörige Bausteine (${directChildren.length})</div>
        <div class="reader-children-grid">${pills}</div>
      </div>
    `);
  }

  if (sections.length === 0) {
    sections.push(`<p style="color:var(--text-secondary);">Für diesen Baustein wurde noch kein Text hinterlegt.</p>`);
  }

  body.innerHTML = sections.join('');
  renderMath(body);
  document.getElementById('mediaModal').classList.add('open');
}

function openChildFromReader(childId) {
  const ch = appData.nodes.find(n => n.id === childId);
  if (!ch) return;
  if (hasReadableContent(ch)) {
    openNodeReader(ch.id);
  } else {
    jumpToNode(ch.id);
  }
}

function editFromReader() {
  const id = activeReaderNodeId;
  closeModal('mediaModal');
  if (id) openNodeEditor(id);
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
  if (id === 'mediaModal') {
    document.getElementById('m-body').innerHTML = '';
    activeReaderNodeId = null;
  }
}

function extractGeoGebraId(input) {
  const m = input.match(/(?:geogebra\.org\/(?:m|calculator|classic)\/)([a-zA-Z0-9]+)/);
  return m ? m[1] : input.trim();
}

function extractYouTubeId(url) {
  const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

// PASSWORT-TRESOR & ADMIN-LOGIK
async function deriveAesKey(password, saltBytes) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations: 120000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptVault(payloadObj, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const encoded = new TextEncoder().encode(JSON.stringify(payloadObj));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return JSON.stringify({
    s: btoa(String.fromCharCode(...salt)),
    i: btoa(String.fromCharCode(...iv)),
    c: btoa(String.fromCharCode(...new Uint8Array(cipher)))
  });
}

async function decryptVault(vaultJsonStr, password) {
  const { s, i, c } = JSON.parse(vaultJsonStr);
  const salt = Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
  const iv = Uint8Array.from(atob(i), ch => ch.charCodeAt(0));
  const cipher = Uint8Array.from(atob(c), ch => ch.charCodeAt(0));
  const key = await deriveAesKey(password, salt);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  return JSON.parse(new TextDecoder().decode(plain));
}

function switchAuthView(view) {
  const hasVault = Boolean(localStorage.getItem(VAULT_STORAGE_KEY));
  const target = view || (hasVault ? 'unlock' : 'setup');
  document.getElementById('unlockForm').classList.toggle('hidden', target !== 'unlock');
  document.getElementById('setupForm').classList.toggle('hidden', target !== 'setup');
  document.getElementById('authModalTitle').textContent =
    target === 'unlock' ? 'Admin-Passwort eingeben' : 'Admin-Zugang einmalig einrichten';
}

function openAdminAuth() {
  switchAuthView();
  document.getElementById('authModal').classList.add('open');
  setTimeout(() => {
    const inp = document.getElementById('unlockForm').classList.contains('hidden')
      ? document.getElementById('ghToken')
      : document.getElementById('unlockPassword');
    if (inp) inp.focus();
  }, 50);
}

async function handleVaultSetup(e) {
  e.preventDefault();
  const cfg = {
    owner: document.getElementById('ghOwner').value.trim(),
    repo: document.getElementById('ghRepo').value.trim(),
    branch: document.getElementById('ghBranch').value.trim(),
    token: document.getElementById('ghToken').value.trim()
  };
  const pw = document.getElementById('newVaultPassword').value;
  const encrypted = await encryptVault(cfg, pw);
  localStorage.setItem(VAULT_STORAGE_KEY, encrypted);
  sessionStorage.setItem('mw_gh_cfg', JSON.stringify(cfg));
  ghConfig = cfg;
  activateAdminUI();
  closeModal('authModal');
  showToast('Tresor gespeichert & Bearbeitungsmodus aktiv');
}

async function handleVaultUnlock(e) {
  e.preventDefault();
  const pw = document.getElementById('unlockPassword').value;
  const vaultStr = localStorage.getItem(VAULT_STORAGE_KEY);
  try {
    const cfg = await decryptVault(vaultStr, pw);
    ghConfig = cfg;
    sessionStorage.setItem('mw_gh_cfg', JSON.stringify(cfg));
    document.getElementById('unlockPassword').value = '';
    activateAdminUI();
    closeModal('authModal');
    showToast('Bearbeitungsmodus aktiv');
  } catch {
    alert('Falsches Admin-Passwort.');
  }
}

function exportVaultString() {
  const v = localStorage.getItem(VAULT_STORAGE_KEY);
  if (!v) return;
  navigator.clipboard.writeText(v).then(() => showToast('Verschlüsselter Sync-Code kopiert'));
}

function importVaultPrompt() {
  const code = prompt('Füge hier den verschlüsselten Sync-Code von deinem anderen Gerät ein:');
  if (!code) return;
  try {
    const parsed = JSON.parse(code.trim());
    if (parsed.s && parsed.i && parsed.c) {
      localStorage.setItem(VAULT_STORAGE_KEY, code.trim());
      switchAuthView('unlock');
      showToast('Sync-Code importiert! Jetzt Passwort eingeben.');
    } else {
      alert('Ungültiger Sync-Code.');
    }
  } catch {
    alert('Ungültiges Format.');
  }
}

function restoreAdminSession() {
  const saved = sessionStorage.getItem('mw_gh_cfg');
  if (saved) {
    ghConfig = JSON.parse(saved);
    activateAdminUI();
  }
}

function activateAdminUI() {
  isAdmin = true;
  document.body.classList.add('is-admin');
  document.getElementById('adminBar').classList.remove('hidden');
  document.getElementById('adminLoginBtn').classList.add('hidden');
}

function logoutAdmin() {
  isAdmin = false;
  ghConfig = null;
  showAllAdmin = false;
  const toggle = document.getElementById('showAllToggle');
  if (toggle) toggle.checked = false;
  sessionStorage.removeItem('mw_gh_cfg');
  document.body.classList.remove('is-admin');
  document.getElementById('adminBar').classList.add('hidden');
  document.getElementById('adminLoginBtn').classList.remove('hidden');
  applyVisibilityFilter();
  showToast('Bearbeitungsmodus beendet');
}

function toggleShowAll(checked) {
  showAllAdmin = checked;
  applyVisibilityFilter();
}

function autoArrangeActiveCluster() {
  if (!activeTopicId) {
    showToast('Bitte zuerst ein Themengebiet auswählen');
    return;
  }
  const topic = appData.nodes.find(n => n.id === activeTopicId);
  if (!topic) return;

  const kidsMap = new Map(appData.nodes.map(n => [n.id, []]));
  appData.nodes.forEach(n => {
    if (n.parentId && kidsMap.has(n.parentId) && isNodeAllowedByGrade(n)) {
      kidsMap.get(n.parentId).push(n);
    }
  });
  kidsMap.forEach(arr => arr.sort((a, b) => (a.minGrade || 5) - (b.minGrade || 5) || a.title.localeCompare(b.title)));

  function countLeaves(nid) {
    const k = kidsMap.get(nid) || [];
    return k.length === 0 ? 1 : k.reduce((sum, ch) => sum + countLeaves(ch.id), 0);
  }

  const directKids = kidsMap.get(topic.id) || [];
  if (directKids.length === 0) return;

  const rowUnit = 245;
  const colStep = 395;
  const totalUnits = directKids.reduce((s, dk) => s + countLeaves(dk.id), 0);
  let curY = topic.y - ((totalUnits - 1) * rowUnit) / 2;

  function layoutSubtree(curr, depthCol, yCursor) {
    const kids = kidsMap.get(curr.id) || [];
    const span = countLeaves(curr.id);
    curr.x = Math.round(topic.x + depthCol * colStep);
    curr.y = Math.round(yCursor + ((span - 1) * rowUnit) / 2);
    let childY = yCursor;
    kids.forEach(k => {
      const kSpan = countLeaves(k.id);
      layoutSubtree(k, depthCol + 1, childY);
      childY += kSpan * rowUnit;
    });
  }

  directKids.forEach(dk => {
    const span = countLeaves(dk.id);
    layoutSubtree(dk, 1, curY);
    curY += span * rowUnit;
  });

  renderAll();
  showToast('Cluster geordnet');
}

function attachAdminDrag(el, nodeObj) {
  let dragging = false, startMouseX = 0, startMouseY = 0, origX = 0, origY = 0;

  function beginDrag(clientX, clientY) {
    dragging = true;
    el.classList.add('node-dragging');
    startMouseX = clientX;
    startMouseY = clientY;
    origX = nodeObj.x;
    origY = nodeObj.y;
  }

  function moveDrag(clientX, clientY) {
    if (!dragging) return;
    nodeObj.x = Math.round(origX + (clientX - startMouseX) / scale);
    nodeObj.y = Math.round(origY + (clientY - startMouseY) / scale);
    el.style.left = nodeObj.x + 'px';
    el.style.top = nodeObj.y + 'px';
    drawEdges(new Map(appData.nodes.map(n => [n.id, n])));
    applyVisibilityFilter();
  }

  function endDrag() {
    if (!dragging) return;
    dragging = false;
    el.classList.remove('node-dragging');
  }

  el.addEventListener('mousedown', e => {
    if (!isAdmin || e.target.closest('button')) return;
    e.stopPropagation();
    beginDrag(e.clientX, e.clientY);
  });
  window.addEventListener('mousemove', e => moveDrag(e.clientX, e.clientY));
  window.addEventListener('mouseup', endDrag);

  el.addEventListener('touchstart', e => {
    if (!isAdmin || e.target.closest('button') || e.touches.length !== 1) return;
    e.stopPropagation();
    beginDrag(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: false });

  el.addEventListener('touchmove', e => {
    if (!dragging || e.touches.length !== 1) return;
    e.preventDefault();
    e.stopPropagation();
    moveDrag(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: false });

  el.addEventListener('touchend', endDrag);
  el.addEventListener('touchcancel', endDrag);
}

function toggleParentSelectVisibility() {
  const lvl = document.getElementById('ed-level').value;
  document.getElementById('ed-parent-wrap').classList.toggle('hidden', lvl === '1');
}

function openNodeEditor(nodeId) {
  const parentSelect = document.getElementById('ed-parent');
  parentSelect.innerHTML = appData.nodes
    .filter(n => n.id !== nodeId)
    .map(n => `<option value="${n.id}">[Ebene ${n.level}] ${n.title}</option>`)
    .join('');

  const ggbList = document.getElementById('ed-ggb-list');
  const vidList = document.getElementById('ed-vid-list');
  ggbList.innerHTML = '';
  vidList.innerHTML = '';

  const levelWrap = document.getElementById('ed-level-wrap');
  const levelSelect = document.getElementById('ed-level');
  const gradeSelect = document.getElementById('ed-grade');

  if (nodeId) {
    const n = appData.nodes.find(item => item.id === nodeId);
    const isRootDomain = DOMAIN_IDS.has(n.id) || n.level === 1;
    if (isRootDomain) n.level = 1;

    document.getElementById('ed-heading').textContent = isRootDomain ? 'Hauptgebiet (Band) bearbeiten' : 'Baustein bearbeiten';
    document.getElementById('ed-id').value = n.id;
    document.getElementById('ed-title').value = n.title;
    levelSelect.value = String(n.level);
    levelWrap.classList.toggle('hidden', isRootDomain);
    gradeSelect.value = String(n.minGrade || 5);
    parentSelect.value = n.parentId || '';
    document.getElementById('ed-text').value = n.text || '';
    document.getElementById('ed-delete-btn').classList.toggle('hidden', isRootDomain);

    (n.media || []).forEach(m => {
      if (m.type === 'ggb') addMediaRow('ggb', m.label, m.ggbId || m.url || '');
      else addMediaRow(m.type, m.label, m.url || '');
    });
  } else {
    document.getElementById('ed-heading').textContent = 'Neuen Baustein anlegen';
    document.getElementById('ed-id').value = '';
    document.getElementById('ed-title').value = '';
    levelWrap.classList.remove('hidden');
    levelSelect.value = activeTopicId ? '3' : '2';
    gradeSelect.value = String(maxGradeFilter || 7);
    if (activeTopicId) parentSelect.value = activeTopicId;
    else if (activeDomainId) parentSelect.value = activeDomainId;
    document.getElementById('ed-text').value = '';
    document.getElementById('ed-delete-btn').classList.add('hidden');
  }
  toggleParentSelectVisibility();
  document.getElementById('editorModal').classList.add('open');
}

function addMediaRow(type, label = '', value = '') {
  const container = type === 'ggb' ? document.getElementById('ed-ggb-list') : document.getElementById('ed-vid-list');
  const row = document.createElement('div');
  row.className = 'media-row';
  row.dataset.type = type;
  const placeholder = type === 'ggb' ? 'GeoGebra-ID oder Link' : 'YouTube-Link oder MP4-URL';
  row.innerHTML = `
    <input type="text" class="m-label" placeholder="Button-Titel" value="${label}" required />
    <input type="text" class="m-val" placeholder="${placeholder}" value="${value}" required />
    <button type="button" class="btn-danger" onclick="this.parentElement.remove()">&times;</button>
  `;
  container.appendChild(row);
}

function saveNodeFromEditor(e) {
  e.preventDefault();
  const id = document.getElementById('ed-id').value;
  const title = document.getElementById('ed-title').value.trim();
  const isRootDomain = DOMAIN_IDS.has(id);
  const parsedLevel = parseInt(document.getElementById('ed-level').value, 10);
  const level = isRootDomain ? 1 : (Number.isNaN(parsedLevel) ? 3 : parsedLevel);
  const minGrade = parseInt(document.getElementById('ed-grade').value, 10) || 5;
  const parentId = level === 1 ? null : document.getElementById('ed-parent').value;
  const text = document.getElementById('ed-text').value;

  const media = [];
  document.querySelectorAll('#ed-ggb-list .media-row').forEach(r => {
    media.push({ type: 'ggb', label: r.querySelector('.m-label').value.trim(), ggbId: extractGeoGebraId(r.querySelector('.m-val').value) });
  });
  document.querySelectorAll('#ed-vid-list .media-row').forEach(r => {
    media.push({ type: r.dataset.type, label: r.querySelector('.m-label').value.trim(), url: r.querySelector('.m-val').value.trim() });
  });

  const parentNode = parentId ? appData.nodes.find(n => n.id === parentId) : null;
  if (id) {
    const existing = appData.nodes.find(n => n.id === id);
    existing.title = title;
    existing.level = level;
    existing.minGrade = minGrade;
    existing.parentId = parentId;
    existing.text = text;
    existing.media = media;
    if (level === 1) existing.domain = title;
    else if (parentNode) existing.domain = parentNode.domain;
  } else {
    const newId = 'node-' + Date.now();
    appData.titleToId[title] = newId;
    appData.nodes.push({
      id: newId,
      level,
      minGrade,
      parentId,
      domain: level === 1 ? title : (parentNode ? parentNode.domain : 'Algebra'),
      title,
      text,
      x: parentNode ? parentNode.x + 395 : 0,
      y: parentNode ? parentNode.y : 0,
      color: parentNode ? parentNode.color : '#2B6CB0',
      media
    });
  }

  renderAll();
  closeModal('editorModal');
  showToast('Änderung übernommen – über „Veröffentlichen“ speichern');
}

function deleteCurrentNode() {
  const id = document.getElementById('ed-id').value;
  if (!id || DOMAIN_IDS.has(id)) return;
  appData.nodes = appData.nodes.filter(n => n.id !== id);
  renderAll();
  closeModal('editorModal');
  showToast('Baustein entfernt');
}

async function saveToGitHub() {
  if (!ghConfig) return;
  const btn = document.getElementById('saveGithubBtn');
  btn.textContent = 'Speichere…';
  btn.disabled = true;

  const apiUrl = `https://api.github.com/repos/${ghConfig.owner}/${ghConfig.repo}/contents/data/nodes.json`;
  const headers = {
    'Authorization': `Bearer ${ghConfig.token}`,
    'Accept': 'application/vnd.github+json',
    'Content-Type': 'application/json'
  };

  try {
    let sha = undefined;
    const getRes = await fetch(`${apiUrl}?ref=${ghConfig.branch}`, { headers });
    if (getRes.ok) {
      const fileData = await getRes.json();
      sha = fileData.sha;
    }

    const jsonString = JSON.stringify(appData, null, 2);
    const base64Content = btoa(unescape(encodeURIComponent(jsonString)));

    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message: 'Update Mathe-Wissensraum via Admin-UI',
        content: base64Content,
        branch: ghConfig.branch,
        ...(sha ? { sha } : {})
      })
    });

    if (!putRes.ok) {
      const err = await putRes.json();
      throw new Error(err.message || 'GitHub API Fehler');
    }
    showToast('Veröffentlicht! In ca. 30 Sek. auf GitHub Pages live.');
  } catch (err) {
    alert('Speichern fehlgeschlagen: ' + err.message);
  } finally {
    btn.textContent = 'Veröffentlichen';
    btn.disabled = false;
  }
}

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  setTimeout(() => t.classList.add('hidden'), 3500);
}

init();


/* =========================================================================
   SKILLTREE: ORGANISCHES WACHSTUM VON UNTEN NACH OBEN + ZOOM & PAN CANVAS
   ========================================================================= */
let skilltreeLevelFilter = 'all'; // Standard: Gesamter Baum (Kl. 5 unten bis Q2 oben)
let skilltreeDomainFilter = 'all';
let selectedSkillId = null;
let stInspectorOpen = true;

// Eigener Zoom- & Pan-Kamerazustand für den Skilltree-Canvas (identisch zum Wissensraum)
let stScale = 0.42, stPanX = 0, stPanY = 0;
let stHasInitializedCamera = false;
let stWorldBounds = { minX: -1200, maxX: 1200, minY: -2400, maxY: 300 };
let stLayoutPositions = new Map(); // id -> { x, y, width, height }
let stCanvasEventsBound = false;

const PILLAR_ORDER = ['arithmetik-algebra', 'geometrie', 'analysis', 'stochastik'];
const PILLAR_LABELS = {
  'arithmetik-algebra': 'Arithmetik & Algebra',
  'geometrie': 'Geometrie',
  'analysis': 'Analysis',
  'stochastik': 'Stochastik'
};

function getSkilltreeGradeLabel(g) {
  if (g === 11) return 'EF (Kl. 11)';
  if (g === 12) return 'Q1 (Kl. 12)';
  if (g === 13) return 'Q2 (Kl. 13)';
  return `Klasse ${g}`;
}

function getSkilltreeShortGrade(g) {
  if (g === 11) return 'EF';
  if (g === 12) return 'Q1';
  if (g === 13) return 'Q2';
  return `Kl. ${g}`;
}

function getLevelMilestoneDefs() {
  return [
    {
      id: 'milestone-k5-algebra',
      title: 'Levelgrenze Kl. 5 · Terme & Rechengesetze',
      domain: 'Algebra',
      rootDomainId: 'arithmetik-algebra',
      minGrade: 5,
      summary: 'Wurzel-Abschluss Klasse 5: Sicheres Rechnen in ℕ und ℤ, Rechengesetze und Rechenterme als tragende Stütze für Variablen und Gleichungen.',
      reqIds: ['zahlenbereiche', 'natuerliche-zahlen', 'ganze-zahlen', 'grundrechenarten-und-gesetze', 'addition', 'subtraktion', 'multiplikation', 'division', 'schriftliche-division', 'kommutativgesetz', 'assoziativgesetz', 'distributivgesetz', 'rechenterme', 'potenzschreibweise']
    },
    {
      id: 'milestone-k5-geometrie',
      title: 'Levelgrenze Kl. 5 · Figuren, Symmetrie & Quader',
      domain: 'Geometrie',
      rootDomainId: 'geometrie',
      minGrade: 5,
      summary: 'Wurzel-Abschluss Klasse 5: Grundbegriffe, Koordinatensystem, Flächen sowie Schrägbilder, Netze und Quader als Basis für Dreiecke und Körper.',
      reqIds: ['grundlegende-definitionen', 'punkt', 'gerade', 'ebene', 'beziehungen', 'lagebeziehung-und-symmetrie', 'parallelitaet', 'orthogonolaitaet', 'achsensymmetrie', 'ebene-figuren', 'strecke', 'vierecke', 'kartesisches-koordinatensystem', 'umfang-und-flaecheninhalt', 'zerlegungs-und-ergaenzungsstrategien-zur-flaechenbestimmung', 'abbildungen', 'verschiebungen-drehungen-punkt-und-achsenspiegelung', 'koerper', 'quader', 'schraegbilder-und-netze', 'oberflaecheninhalt-und-volumen']
    },
    {
      id: 'milestone-k5-stochastik',
      title: 'Levelgrenze Kl. 5 · Daten & Säulendiagramme',
      domain: 'Stochastik',
      rootDomainId: 'stochastik',
      minGrade: 5,
      summary: 'Wurzel-Abschluss Klasse 5: Urlisten, Strichlisten und Säulendiagramme als Basis für relative Häufigkeiten und Wahrscheinlichkeit.',
      reqIds: ['statistische-daten', 'datenerhebung', 'urlisten', 'strichlisten', 'darstellungen', 'saeulendiagramme']
    },
    {
      id: 'milestone-k6-basis',
      title: 'Levelgrenze Kl. 6 · Rationale Zahlen, Winkel & Häufigkeiten',
      domain: 'Übergreifend',
      rootDomainId: 'arithmetik-algebra',
      minGrade: 6,
      summary: 'Schwelle nach Klasse 6: Rechnen mit rationalen Zahlen, Dreiecke/Kreise/Winkel sowie Häufigkeiten, Mittelwert und erste Zufallsexperimente.',
      reqIds: ['rationale-zahlen', 'zehnerpotenzschreibweise', 'dreiecke', 'kreise', 'winkel', 'punktsymmetrie', 'arithmetisches-mittel', 'relative-und-absolute-haeufigkeiten', 'wahrscheinlichkeit']
    },
    {
      id: 'milestone-k7-basis',
      title: 'Levelgrenze Kl. 7 · Variablen, Lineare Funktionen & Sätze',
      domain: 'Übergreifend',
      rootDomainId: 'analysis',
      minGrade: 7,
      summary: 'Mittelstufen-Schwelle (Kl. 7): Termumformung, lineare Gleichungen, lineare Funktionen sowie Kongruenz-/Winkelsätze und Baumdiagramme.',
      reqIds: ['variablen', 'termumformung', 'lineare-gleichungen', 'lineare-funktionen', 'funktionsgleichung-lin', 'kongruenzsaetze', 'satz-des-thales', 'baumdiagramm']
    },
    {
      id: 'milestone-k8-basis',
      title: 'Levelgrenze Kl. 8 · Reelle Zahlen, LGS & Quadratische Funktionen',
      domain: 'Übergreifend',
      rootDomainId: 'analysis',
      minGrade: 8,
      summary: 'Schwelle nach Klasse 8: Wurzeln & reelle Zahlen, lineare Gleichungssysteme, quadratische Funktionen und Urnenmodelle.',
      reqIds: ['reelle-zahlen', 'wurzelgesetze', 'lineare-gleichungssysteme', 'quadratische-funktionen', 'scheitelpunktsform', 'normalform', 'urnenmodelle-ziehen-mit-und-ohne-zuruecklegen']
    },
    {
      id: 'milestone-k9-basis',
      title: 'Levelgrenze Kl. 9 · Potenzen, Pythagoras & Vierfeldertafel',
      domain: 'Übergreifend',
      rootDomainId: 'geometrie',
      minGrade: 9,
      summary: 'Schwelle nach Klasse 9: Potenzgesetze, quadratische Gleichungen, Satz des Pythagoras, Ähnlichkeit und bedingte Wahrscheinlichkeit.',
      reqIds: ['potenzgesetze', 'quadratische-gleichungen', 'faktorisierte-form', 'satz-des-pythagoras', 'zentrische-streckung-aehnlichkeit', 'bedingte-wahrscheinlichkeit', 'vierfeldertafel']
    },
    {
      id: 'milestone-k10-sek1',
      title: 'Levelgrenze Kl. 10 · Sek-I-Abschluss & Oberstufen-Fundament',
      domain: 'Sek I Abschluss',
      rootDomainId: 'analysis',
      minGrade: 10,
      summary: 'Übergang in die Oberstufe (EF): Exponentialfunktionen & Logarithmen, Trigonometrie (Sinus, Kosinus, Tangens) und Potenzfunktionen.',
      reqIds: ['exponentialfunktionen', 'exponentialgleichungen', 'logarithmieren-als-umkehrung-des-potenzierens', 'potenzfunktionen', 'sinus', 'kosinus', 'tangens']
    },
    {
      id: 'milestone-k11-ef',
      title: 'Levelgrenze EF (Kl. 11) · Ableitung, Vektoren & Zufallsgrößen',
      domain: 'Oberstufe EF',
      rootDomainId: 'analysis',
      minGrade: 11,
      summary: 'Fundament der Qualifikationsphase: Differentialrechnung, Vektoren/Geraden im Raum und Erwartungswert/Standardabweichung.',
      reqIds: ['ganzrationale-funktionen', 'grundlagen-des-ableitungsbegriffs', 'ableitungsregeln-potenz-summen-faktorregel', 'extrempunkte', 'koordinatisierungen-des-raumes-punkte-ortsvektoren-vektoren', 'geraden-und-strecken-in-parameterform', 'erwartungswert', 'standardabweichung']
    },
    {
      id: 'milestone-k12-q1',
      title: 'Levelgrenze Q1 (Kl. 12) · Integral, Ebenen & Binomialverteilung',
      domain: 'Oberstufe Q1',
      rootDomainId: 'analysis',
      minGrade: 12,
      summary: 'Kernkompetenzen der Q1: Produkt-/Kettenregel, e-Funktion, Integralrechnung & Hauptsatz, Ebenen/Skalarprodukt und Binomialverteilung.',
      reqIds: ['produktregel', 'kettenregel', 'e-funktionen', 'hauptsatz-der-differential-und-integralrechnung', 'stammfunktion', 'ebenen-in-parameterform-koordinatenform-normalenform', 'skalarprodukt-geometrische-deutung-berechnung', 'binomialverteilung']
    },
    {
      id: 'milestone-k13-abitur',
      title: 'Baumkrone Q2 (Kl. 13) · Abitur-Gesamtfundament',
      domain: 'Abitur Q2',
      rootDomainId: 'analysis',
      minGrade: 13,
      summary: 'Höchste Ausbaustufe (Abitur Q2): Funktionsscharen, Rotationskörper, Abstände im Raum, Normalverteilung und Hypothesentests.',
      reqIds: ['funktionsscharen', 'volumina-von-rotationskoerpern', 'abstaende-zwischen-punkt-gerade-und-ebene', 'normalverteilung', 'hypothesentesten']
    }
  ];
}

function buildPrerequisiteGraph(nodes) {
  const maxSelectedGrade = skilltreeLevelFilter === 'all' ? 13 : skilltreeLevelFilter;
  const futureMaxGrade = skilltreeLevelFilter === 'all' ? 13 : Math.min(13, maxSelectedGrade + 2);

  const byId = new Map(nodes.map(n => [n.id, n]));
  const byTitle = new Map();
  nodes.forEach(n => {
    byTitle.set(n.title.toLowerCase(), n);
    if (n.fullTitle) byTitle.set(n.fullTitle.toLowerCase(), n);
  });

  const activeNodes = nodes.filter(n => (n.minGrade || 5) <= futureMaxGrade);
  const activeIdSet = new Set(activeNodes.map(n => n.id));

  const edges = [];
  const edgeSet = new Set();
  const addEdge = (from, to, kind = 'tree', label = '') => {
    if (!from || !to || from === to) return;
    if (!edgeSet.has(`${from}->${to}`)) {
      edgeSet.add(`${from}->${to}`);
      edges.push({ from, to, kind, label });
    }
  };

  // 1. Strukturelle Baum-Kanten (Wurzel/Stamm unten -> untergeordnete Äste darüber)
  activeNodes.forEach(n => {
    if (n.parentId && activeIdSet.has(n.parentId)) {
      const parentNode = byId.get(n.parentId);
      const isFutureSupport = (parentNode.minGrade || 5) <= maxSelectedGrade && (n.minGrade || 5) > maxSelectedGrade;
      addEdge(n.parentId, n.id, isFutureSupport ? 'future-support' : 'tree', isFutureSupport ? 'Wächst in Folge-Niveau' : 'Teilgebiet');
    }
  });

  // 2. Inhaltliche Voraussetzungs-Verweise [[...]]
  const linkRegex = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
  activeNodes.forEach(n => {
    if (!n.text) return;
    let m;
    while ((m = linkRegex.exec(n.text)) !== null) {
      const targetTitle = (m[2] || m[1]).trim().toLowerCase();
      const targetNode = byTitle.get(targetTitle);
      if (targetNode && activeIdSet.has(targetNode.id)) {
        const gFrom = targetNode.minGrade || 5;
        const gTo = n.minGrade || 5;
        if (gFrom <= gTo) {
          const isFutureSupport = gFrom <= maxSelectedGrade && gTo > maxSelectedGrade;
          addEdge(targetNode.id, n.id, isFutureSupport ? 'future-support' : 'prereq', 'Voraussetzung');
        }
      }
    }
  });

  const allSkillItems = [];
  activeNodes.forEach(n => {
    const rootId = getDomainRootId(n, byId);
    const g = n.minGrade || 5;
    const isFuture = skilltreeLevelFilter !== 'all' && g > maxSelectedGrade;
    allSkillItems.push({
      ...n,
      rootDomainId: rootId,
      isMilestone: false,
      isFuture,
      tierGrade: g
    });
  });

  // 3. Levelgrenzen-Meilensteine
  const milestones = getLevelMilestoneDefs().filter(ms => ms.minGrade <= maxSelectedGrade);
  milestones.forEach(ms => {
    const validReqs = ms.reqIds.filter(rid => activeIdSet.has(rid));
    const palette = APPLE_DOMAIN_PALETTES[ms.rootDomainId] || APPLE_DOMAIN_PALETTES['arithmetik-algebra'];
    allSkillItems.push({
      id: ms.id,
      title: ms.title,
      domain: ms.domain,
      rootDomainId: ms.rootDomainId,
      minGrade: ms.minGrade,
      tierGrade: ms.minGrade,
      level: 4,
      text: ms.summary,
      color: palette[1] || '#2B6CB0',
      isMilestone: true,
      isFuture: false
    });
    validReqs.forEach(rid => addEdge(rid, ms.id, 'milestone', `Levelgrenze Kl. ${ms.minGrade}`));

    // Verbinde Levelgrenze nach oben mit den zentralen zukünftigen Grundlagen der direkt folgenden Stufe
    const nextGrade = ms.minGrade + 1;
    if (nextGrade <= futureMaxGrade) {
      const nextStageRoots = allSkillItems.filter(it =>
        !it.isMilestone &&
        it.minGrade === nextGrade &&
        it.level <= 2 &&
        (ms.domain === 'Übergreifend' || ms.domain === 'Sek I Abschluss' || ms.domain === 'Oberstufe EF' || ms.domain === 'Oberstufe Q1' || it.rootDomainId === ms.rootDomainId)
      );
      nextStageRoots.forEach(ns => {
        addEdge(ms.id, ns.id, 'future-support', `Öffnet Niveau ${getSkilltreeShortGrade(nextGrade)}`);
      });
    }
  });

  const itemIds = new Set(allSkillItems.map(i => i.id));
  const validEdges = edges.filter(e => itemIds.has(e.from) && itemIds.has(e.to));

  const incomingMap = new Map();
  const outgoingMap = new Map();
  allSkillItems.forEach(it => {
    incomingMap.set(it.id, new Set());
    outgoingMap.set(it.id, new Set());
  });
  validEdges.forEach(e => {
    incomingMap.get(e.to).add(e.from);
    outgoingMap.get(e.from).add(e.to);
  });

  allSkillItems.forEach(it => {
    it.requires = Array.from(incomingMap.get(it.id) || []);
    it.unlocks = Array.from(outgoingMap.get(it.id) || []);
  });

  return { items: allSkillItems, edges: validEdges, maxSelectedGrade, futureMaxGrade };
}

function collectAncestorChain(startId, itemMap) {
  const visited = new Set();
  const stack = [startId];
  while (stack.length > 0) {
    const curr = stack.pop();
    const node = itemMap.get(curr);
    if (!node) continue;
    (node.requires || []).forEach(reqId => {
      if (!visited.has(reqId) && itemMap.has(reqId)) {
        visited.add(reqId);
        stack.push(reqId);
      }
    });
  }
  return visited;
}

function collectDescendantChain(startId, itemMap) {
  const visited = new Set();
  const stack = [startId];
  while (stack.length > 0) {
    const curr = stack.pop();
    const node = itemMap.get(curr);
    if (!node) continue;
    (node.unlocks || []).forEach(unlId => {
      if (!visited.has(unlId) && itemMap.has(unlId)) {
        visited.add(unlId);
        stack.push(unlId);
      }
    });
  }
  return visited;
}

/* =========================================================================
   2D-BAUMLAYOUT VON UNTEN NACH OBEN (WURZELN UNTEN -> KRONE OBEN)
   ========================================================================= */
function computeBottomUpTreeLayout(filteredItems, filteredEdges, visiblePillars, maxSelectedGrade) {
  const CARD_W = 248;
  const CARD_H = 104;
  const H_GAP = 32;
  const ROW_STEP_Y = 142;      // Vertikaler Abstand zwischen gestapelten Reihen innerhalb eines Niveaus
  const BOUNDARY_GAP_Y = 148;  // Platz für die Levelgrenzen-Linie & Meilenstein-Karten oberhalb eines Niveaus
  const PILLAR_GAP_X = 110;

  const itemMap = new Map(filteredItems.map(i => [i.id, i]));
  const gradesPresent = Array.from(new Set(filteredItems.map(i => i.tierGrade))).sort((a, b) => a - b);

  // 1. Jeder Knoten erhält einen horizontalen Stütz-Schwerpunkt (supportX) auf Basis seiner Wurzeln/Voraussetzungen
  const rawWeight = new Map();
  PILLAR_ORDER.forEach((pid, pIdx) => {
    const pillarL2 = filteredItems
      .filter(it => it.rootDomainId === pid && it.level === 2 && !it.isMilestone)
      .sort((a, b) => (a.minGrade || 5) - (b.minGrade || 5) || a.title.localeCompare(b.title));
    pillarL2.forEach((n, idx) => {
      rawWeight.set(n.id, pIdx * 10000 + (idx + 1) * 100);
    });
  });

  gradesPresent.forEach(g => {
    filteredItems.filter(it => it.tierGrade === g && !it.isMilestone).forEach(it => {
      if (rawWeight.has(it.id)) return;
      const pIdx = Math.max(0, PILLAR_ORDER.indexOf(it.rootDomainId));
      const reqWeights = (it.requires || [])
        .map(rid => rawWeight.get(rid))
        .filter(w => typeof w === 'number');
      if (reqWeights.length > 0) {
        rawWeight.set(it.id, reqWeights.reduce((a, b) => a + b, 0) / reqWeights.length);
      } else {
        rawWeight.set(it.id, pIdx * 10000 + 5000);
      }
    });
  });

  // 2. Pro Säule und Niveau: Bestimme benötigte Spaltenbreite, damit nichts überlappt
  // Maximal 4 Karten nebeneinander pro Säule und Reihe -> bei mehr Karten wird in saubere Stütz-Reihen nach oben gestaffelt
  const MAX_COLS_PER_PILLAR = 4;
  const pillarColCounts = new Map();
  visiblePillars.forEach(pid => {
    let maxCols = 2;
    gradesPresent.forEach(g => {
      const cnt = filteredItems.filter(it => it.rootDomainId === pid && it.tierGrade === g && !it.isMilestone).length;
      const cols = Math.min(MAX_COLS_PER_PILLAR, Math.max(1, cnt));
      if (cols > maxCols) maxCols = cols;
    });
    pillarColCounts.set(pid, maxCols);
  });

  // X-Bereiche für jede sichtbare Fachsäule berechnen (zentriert um x = 0)
  let totalWidth = 0;
  const pillarXSpan = new Map();
  visiblePillars.forEach((pid, idx) => {
    const cols = pillarColCounts.get(pid);
    const w = cols * CARD_W + (cols - 1) * H_GAP;
    pillarXSpan.set(pid, { start: totalWidth, width: w, cols });
    totalWidth += w + (idx < visiblePillars.length - 1 ? PILLAR_GAP_X : 0);
  });

  const offsetX = -totalWidth / 2;
  visiblePillars.forEach(pid => {
    const span = pillarXSpan.get(pid);
    span.left = span.start + offsetX;
    span.center = span.left + span.width / 2;
  });

  // 3. Von UNTEN (y = 0) nach OBEN (negative Y-Werte) jedes Niveau platzieren!
  const positions = new Map();
  const tierBands = []; // Speichert { grade, bottomY, topY, boundaryY, isFutureTier }
  let currentY = 0; // Startet bei y = 0 (Boden / Wurzeln Klasse 5)

  gradesPresent.forEach(g => {
    const isFutureTier = skilltreeLevelFilter !== 'all' && g > maxSelectedGrade;
    const tierBottomY = currentY;
    let maxRowsInThisGrade = 1;

    visiblePillars.forEach(pid => {
      const span = pillarXSpan.get(pid);
      const nodesInCell = filteredItems
        .filter(it => it.rootDomainId === pid && it.tierGrade === g && !it.isMilestone)
        .sort((a, b) => {
          // Zuerst Level-1/2 Anker unten, dann untergeordnete Bausteine direkt darüber, sortiert nach Stütz-Gewicht
          if (a.level !== b.level) return a.level - b.level;
          const wa = rawWeight.get(a.id) ?? 0;
          const wb = rawWeight.get(b.id) ?? 0;
          if (Math.abs(wa - wb) > 0.1) return wa - wb;
          return a.title.localeCompare(b.title);
        });

      if (nodesInCell.length === 0) return;

      const cols = Math.min(span.cols, nodesInCell.length);
      const rows = Math.ceil(nodesInCell.length / cols);
      if (rows > maxRowsInThisGrade) maxRowsInThisGrade = rows;

      // Platziere jede Reihe von unten nach oben; zentriere die Karten in der Säule bzw. über ihrer Stütze
      for (let r = 0; r < rows; r++) {
        const rowSlice = nodesInCell.slice(r * cols, (r + 1) * cols);
        // Sortiere innerhalb der Reihe exakt nach gewünschter X-Position der tragenden Stütze
        rowSlice.sort((a, b) => {
          const xa = getPreferredSupportX(a, positions, span.center);
          const xb = getPreferredSupportX(b, positions, span.center);
          return xa - xb;
        });

        const rowW = rowSlice.length * CARD_W + (rowSlice.length - 1) * H_GAP;
        // Zentriere die Reihe um den Schwerpunkt der Stützen (geklemmt in die Säulengrenzen)
        const avgSupportX = rowSlice.reduce((acc, item) => acc + getPreferredSupportX(item, positions, span.center), 0) / rowSlice.length;
        const minLeft = span.left;
        const maxLeft = span.left + span.width - rowW;
        const idealLeft = avgSupportX - rowW / 2;
        const rowLeft = Math.max(minLeft, Math.min(maxLeft, idealLeft));

        const cardCenterY = tierBottomY - (CARD_H / 2) - r * ROW_STEP_Y;

        rowSlice.forEach((item, cIdx) => {
          const cardCenterX = rowLeft + (CARD_W / 2) + cIdx * (CARD_W + H_GAP);
          positions.set(item.id, {
            x: cardCenterX,
            y: cardCenterY,
            width: CARD_W,
            height: CARD_H
          });
        });
      }
    });

    const tierTopY = tierBottomY - maxRowsInThisGrade * ROW_STEP_Y - 26;
    let boundaryY = null;

    // Levelgrenze & Meilenstein-Karten oberhalb des Niveaus platzieren
    const milestonesInGrade = filteredItems.filter(it => it.tierGrade === g && it.isMilestone);
    if (!isFutureTier) {
      boundaryY = tierTopY - 46;
      if (milestonesInGrade.length > 0) {
        const msW = 290;
        const msH = 92;
        const msGap = 36;
        const totalMsW = milestonesInGrade.length * msW + (milestonesInGrade.length - 1) * msGap;
        milestonesInGrade.forEach((ms, idx) => {
          // Wenn der Meilenstein zu einer bestimmten Säule gehört und diese sichtbar ist, orientiere ihn an deren X-Position
          const pillarSpan = pillarXSpan.get(ms.rootDomainId);
          const defaultX = -totalMsW / 2 + msW / 2 + idx * (msW + msGap);
          const cx = (milestonesInGrade.length === 1 && pillarSpan)
            ? pillarSpan.center
            : defaultX;
          positions.set(ms.id, {
            x: cx,
            y: boundaryY - 56,
            width: msW,
            height: msH
          });
        });
        currentY = boundaryY - BOUNDARY_GAP_Y;
      } else {
        currentY = boundaryY - 64;
      }
    } else {
      currentY = tierTopY - 54;
    }

    tierBands.push({
      grade: g,
      bottomY: tierBottomY + 24,
      topY: tierTopY,
      boundaryY,
      isFutureTier,
      isTargetBoundary: skilltreeLevelFilter !== 'all' && g === maxSelectedGrade
    });
  });

  // 4. Gesamt-Bounding-Box ermitteln
  let minX = -totalWidth / 2 - 220;
  let maxX = totalWidth / 2 + 120;
  let minY = currentY - 140;
  let maxY = 180;

  positions.forEach(pos => {
    minX = Math.min(minX, pos.x - pos.width / 2 - 220);
    maxX = Math.max(maxX, pos.x + pos.width / 2 + 120);
    minY = Math.min(minY, pos.y - pos.height / 2 - 140);
    maxY = Math.max(maxY, pos.y + pos.height / 2 + 160);
  });

  return {
    positions,
    tierBands,
    pillarXSpan,
    bounds: { minX, maxX, minY, maxY }
  };
}

function getPreferredSupportX(item, positions, fallbackX) {
  const reqPositions = (item.requires || [])
    .map(rid => positions.get(rid))
    .filter(Boolean);
  if (reqPositions.length === 0) return fallbackX;
  return reqPositions.reduce((sum, p) => sum + p.x, 0) / reqPositions.length;
}

/* =========================================================================
   PAN & ZOOM STEUERUNG FÜR DEN SKILLTREE-CANVAS
   ========================================================================= */
function syncStInfiniteGrid() {
  const stVp = document.getElementById('stViewport');
  if (!stVp) return;
  const major = Math.max(28, 140 * stScale);
  const minor = major / 5;
  const cx = stVp.clientWidth / 2 + stPanX;
  const cy = stVp.clientHeight / 2 + stPanY;
  stVp.style.backgroundSize = `${major}px ${major}px, ${minor}px ${minor}px`;
  stVp.style.backgroundPosition = `${cx}px ${cy}px, ${cx}px ${cy}px`;
}

function updateStTransform() {
  const stWorld = document.getElementById('stWorld');
  if (!stWorld) return;
  stWorld.style.transform = `translate(${stPanX}px, ${stPanY}px) scale(${stScale})`;
  syncStInfiniteGrid();
}

function focusSkilltreeAt(worldX, worldY, targetScale, screenOffsetY = 20) {
  stScale = Math.min(2.2, Math.max(0.14, targetScale));
  stPanX = -worldX * stScale;
  stPanY = -worldY * stScale + screenOffsetY;
  updateStTransform();
}

function focusSkilltreeOverview() {
  const stVp = document.getElementById('stViewport');
  if (!stVp) return;
  const { minX, maxX, minY, maxY } = stWorldBounds;
  const worldW = Math.max(800, maxX - minX);
  const worldH = Math.max(800, maxY - minY);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const availW = Math.max(320, stVp.clientWidth - 96);
  const availH = Math.max(320, stVp.clientHeight - 170);
  const fitScale = Math.min(0.68, Math.max(0.16, Math.min(availW / worldW, availH / worldH)));

  focusSkilltreeAt(centerX, centerY, fitScale, 36);
}

function focusSkilltreeNode(nodeId, targetScale = 0.85) {
  const pos = stLayoutPositions.get(nodeId);
  if (!pos) return;
  focusSkilltreeAt(pos.x, pos.y, Math.max(stScale, targetScale), 24);
}

function focusSkilltreeGrade(grade) {
  let sumY = 0, count = 0;
  stLayoutPositions.forEach((pos, id) => {
    const node = appData.nodes.find(n => n.id === id);
    if ((node && (node.minGrade || 5) === grade) || id.includes(`-k${grade}-`)) {
      sumY += pos.y;
      count++;
    }
  });
  if (count > 0) {
    focusSkilltreeAt(0, sumY / count, 0.62, 24);
  }
}

function stZoomAroundScreenPoint(factor, screenX, screenY) {
  const stVp = document.getElementById('stViewport');
  if (!stVp) return;
  const nextScale = Math.min(2.4, Math.max(0.14, stScale * factor));
  if (nextScale === stScale) return;

  const halfW = stVp.clientWidth / 2;
  const halfH = stVp.clientHeight / 2;
  const offsetX = screenX - halfW;
  const offsetY = screenY - halfH;

  const worldX = (offsetX - stPanX) / stScale;
  const worldY = (offsetY - stPanY) / stScale;

  stScale = nextScale;
  stPanX = offsetX - worldX * stScale;
  stPanY = offsetY - worldY * stScale;
  updateStTransform();
}

function bindSkilltreeCanvasEvents() {
  if (stCanvasEventsBound) return;
  const stVp = document.getElementById('stViewport');
  const stWorld = document.getElementById('stWorld');
  if (!stVp || !stWorld) return;
  stCanvasEventsBound = true;

  stVp.addEventListener('wheel', e => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    stZoomAroundScreenPoint(factor, e.clientX, e.clientY);
  }, { passive: false });

  let isStPanning = false, stStartX = 0, stStartY = 0;
  stVp.addEventListener('mousedown', e => {
    if (e.target.closest('.st-node-card')) return;
    isStPanning = true;
    stWorld.classList.add('dragging');
    stStartX = e.clientX - stPanX;
    stStartY = e.clientY - stPanY;
  });
  window.addEventListener('mousemove', e => {
    if (!isStPanning) return;
    stPanX = e.clientX - stStartX;
    stPanY = e.clientY - stStartY;
    updateStTransform();
  });
  window.addEventListener('mouseup', () => {
    if (isStPanning) {
      isStPanning = false;
      stWorld.classList.remove('dragging');
    }
  });

  let stTouchMode = null;
  let stLastTouchX = 0, stLastTouchY = 0;
  let stLastPinchDist = 0;

  stVp.addEventListener('touchstart', e => {
    if (e.touches.length === 2) {
      e.preventDefault();
      stTouchMode = 'pinch';
      stWorld.classList.add('dragging');
      stLastPinchDist = getTouchDistance(e.touches[0], e.touches[1]);
      const mid = getTouchMidpoint(e.touches[0], e.touches[1]);
      stLastTouchX = mid.x;
      stLastTouchY = mid.y;
    } else if (e.touches.length === 1 && !e.target.closest('.st-node-card')) {
      stTouchMode = 'pan';
      stWorld.classList.add('dragging');
      stLastTouchX = e.touches[0].clientX;
      stLastTouchY = e.touches[0].clientY;
    }
  }, { passive: false });

  stVp.addEventListener('touchmove', e => {
    if (stTouchMode === 'pinch' && e.touches.length === 2) {
      e.preventDefault();
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      const mid = getTouchMidpoint(e.touches[0], e.touches[1]);
      if (stLastPinchDist > 0) {
        const factor = dist / stLastPinchDist;
        stPanX += (mid.x - stLastTouchX);
        stPanY += (mid.y - stLastTouchY);
        stZoomAroundScreenPoint(factor, mid.x, mid.y);
      }
      stLastPinchDist = dist;
      stLastTouchX = mid.x;
      stLastTouchY = mid.y;
    } else if (stTouchMode === 'pan' && e.touches.length === 1) {
      e.preventDefault();
      const tx = e.touches[0].clientX;
      const ty = e.touches[0].clientY;
      stPanX += (tx - stLastTouchX);
      stPanY += (ty - stLastTouchY);
      stLastTouchX = tx;
      stLastTouchY = ty;
      updateStTransform();
    }
  }, { passive: false });

  stVp.addEventListener('touchend', e => {
    if (e.touches.length === 0) {
      stTouchMode = null;
      stWorld.classList.remove('dragging');
    } else if (e.touches.length === 1) {
      stTouchMode = 'pan';
      stLastTouchX = e.touches[0].clientX;
      stLastTouchY = e.touches[0].clientY;
    }
  });
}

/* =========================================================================
   RENDERING DES SKILLTREE-CANVAS
   ========================================================================= */
function renderSkilltreeView(resetCamera = false) {
  const nodesLayerEl = document.getElementById('stNodesLayer');
  const edgesSvgEl = document.getElementById('stEdges');
  const hudEl = document.getElementById('stFloatingHud');
  const inspEl = document.getElementById('stFloatingInspector');
  if (!nodesLayerEl || !edgesSvgEl || !hudEl || !inspEl) return;

  bindSkilltreeCanvasEvents();

  const { items, edges, maxSelectedGrade } = buildPrerequisiteGraph(appData.nodes);
  const itemMap = new Map(items.map(i => [i.id, i]));

  const filteredItems = items.filter(it => {
    if (skilltreeDomainFilter === 'all') return true;
    return it.rootDomainId === skilltreeDomainFilter;
  });

  const filteredIds = new Set(filteredItems.map(i => i.id));
  const filteredEdges = edges.filter(e => filteredIds.has(e.from) && filteredIds.has(e.to));

  const visiblePillars = skilltreeDomainFilter === 'all'
    ? PILLAR_ORDER
    : PILLAR_ORDER.filter(p => p === skilltreeDomainFilter);

  const layout = computeBottomUpTreeLayout(filteredItems, filteredEdges, visiblePillars, maxSelectedGrade);
  stLayoutPositions = layout.positions;
  stWorldBounds = layout.bounds;

  // Aktiven Knoten wählen (Standard: Wurzel-Start oder gewählte Levelgrenze)
  const defaultNode = filteredItems.find(i => i.isMilestone && i.minGrade === (skilltreeLevelFilter === 'all' ? 7 : skilltreeLevelFilter))
    || filteredItems.find(i => i.isMilestone)
    || filteredItems[0]
    || null;

  const activeSkill = selectedSkillId && itemMap.has(selectedSkillId) && filteredIds.has(selectedSkillId)
    ? itemMap.get(selectedSkillId)
    : defaultNode;

  if (activeSkill) selectedSkillId = activeSkill.id;

  const upstreamIds = activeSkill ? collectAncestorChain(activeSkill.id, itemMap) : new Set();
  const downstreamIds = activeSkill ? collectDescendantChain(activeSkill.id, itemMap) : new Set();
  const directReqIds = new Set(activeSkill ? (activeSkill.requires || []) : []);
  const directUnlIds = new Set(activeSkill ? (activeSkill.unlocks || []) : []);

  const relatedIds = new Set();
  if (activeSkill) {
    relatedIds.add(activeSkill.id);
    upstreamIds.forEach(id => relatedIds.add(id));
    downstreamIds.forEach(id => relatedIds.add(id));
  }

  // 1. Canvas-Layer aufbauen (Hintergrund-Niveaubänder, Levelgrenzen, Säulen-Köpfe und Skill-Karten)
  let worldHtml = '';

  // Säulen-Beschriftung am Boden (Wurzeln) und an der Krone (oben)
  visiblePillars.forEach(pid => {
    const span = layout.pillarXSpan.get(pid);
    const pNode = appData.nodes.find(n => n.id === pid);
    const col = pNode ? pNode.color : '#2B6CB0';
    worldHtml += `
      <div class="st-pillar-track" style="left:${span.left - 14}px; top:${layout.bounds.minY + 60}px; width:${span.width + 28}px; height:${layout.bounds.maxY - layout.bounds.minY - 120}px; --pillar-color:${col};">
        <div class="st-pillar-banner is-top">
          <span class="st-pillar-dot" style="background:${col}"></span>
          <span>${PILLAR_LABELS[pid] || pid}</span>
        </div>
        <div class="st-pillar-banner is-bottom">
          <span class="st-pillar-dot" style="background:${col}"></span>
          <span>Wurzeln · ${PILLAR_LABELS[pid] || pid}</span>
        </div>
      </div>
    `;
  });

  // Horizontale Niveauschichten & Levelgrenzen (von unten nach oben!)
  const bandLeft = layout.bounds.minX + 40;
  const bandWidth = layout.bounds.maxX - layout.bounds.minX - 60;

  layout.tierBands.forEach(band => {
    const bandHeight = Math.max(120, band.bottomY - band.topY);
    worldHtml += `
      <div class="st-canvas-tier-band ${band.isFutureTier ? 'is-future' : ''}"
           style="left:${bandLeft}px; top:${band.topY}px; width:${bandWidth}px; height:${bandHeight}px;">
        <div class="st-tier-side-badge">
          <span class="st-tier-short">${getSkilltreeShortGrade(band.grade)}</span>
          <span class="st-tier-full">${band.isFutureTier ? 'Zukünftige Grundlagen' : 'Niveau'} · ${getSkilltreeGradeLabel(band.grade)}</span>
        </div>
      </div>
    `;

    if (band.boundaryY !== null) {
      worldHtml += `
        <div class="st-canvas-boundary-line ${band.isTargetBoundary ? 'is-target' : ''}"
             style="left:${bandLeft}px; top:${band.boundaryY}px; width:${bandWidth}px;">
          <span class="st-boundary-tag">
            ${band.isTargetBoundary ? '★ Ziel-Levelgrenze' : 'Levelgrenze'} ${getSkilltreeGradeLabel(band.grade)} ↑
          </span>
        </div>
      `;
    }
  });

  // Skill-Karten auf ihren berechneten (x, y) Baum-Koordinaten
  filteredItems.forEach(node => {
    const pos = layout.positions.get(node.id);
    if (!pos) return;

    const isSelected = activeSkill && activeSkill.id === node.id;
    const isDirectReq = directReqIds.has(node.id);
    const isDirectUnl = directUnlIds.has(node.id);
    const isUpstream = upstreamIds.has(node.id);
    const isDownstream = downstreamIds.has(node.id);
    const isRelated = relatedIds.has(node.id);
    const dimClass = activeSkill && !isRelated ? 'st-dimmed' : '';

    const roleClasses = [
      node.isMilestone ? 'is-milestone' : '',
      node.isFuture ? 'is-future-node' : '',
      node.level === 2 ? 'is-pillar-anchor' : '',
      isSelected ? 'selected' : '',
      isDirectReq ? 'is-direct-support' : '',
      isDirectUnl ? 'is-direct-subordinate' : '',
      !isDirectReq && isUpstream ? 'is-upstream-chain' : '',
      !isDirectUnl && isDownstream ? 'is-downstream-chain' : '',
      dimClass
    ].filter(Boolean).join(' ');

    const reqCount = (node.requires || []).length;
    const unlCount = (node.unlocks || []).length;

    const left = pos.x - pos.width / 2;
    const top = pos.y - pos.height / 2;

    worldHtml += `
      <div class="st-node-card ${roleClasses}"
           id="st-node-${node.id}"
           style="left:${left}px; top:${top}px; width:${pos.width}px; min-height:${pos.height}px; --st-color:${node.color || '#2B6CB0'}"
           onclick="event.stopPropagation(); selectedSkillId='${node.id}'; stInspectorOpen=true; renderSkilltreeView(false);">
        <div class="st-node-top">
          <span class="st-node-domain">${node.level === 2 ? 'Stamm · ' : ''}${node.domain || ''}</span>
          <span class="st-node-grade">${getSkilltreeShortGrade(node.minGrade)}</span>
        </div>
        <div class="st-node-title">${node.title}</div>
        <div class="st-node-meta-row">
          <span class="st-meta-down" title="Tragende Wurzeln darunter">▼ ${reqCount} Stütze${reqCount === 1 ? '' : 'n'}</span>
          <span class="st-meta-up" title="Darauf aufbauende Grundlagen darüber">▲ ${unlCount} Aufbau</span>
        </div>
      </div>
    `;
  });

  nodesLayerEl.innerHTML = worldHtml;

  // 2. SVG-Wachstumspfade von UNTEN (Oberkante der Stütze) nach OBEN (Unterkante des Folge-Bausteins) zeichnen!
  let svgHtml = '';
  filteredEdges.forEach(e => {
    const pFrom = layout.positions.get(e.from);
    const pTo = layout.positions.get(e.to);
    if (!pFrom || !pTo) return;

    // Start: Oberkante der tragenden Stütze (unten) -> Ziel: Unterkante des darauf aufbauenden Skills (oben)
    const x1 = pFrom.x + 8000;
    const y1 = (pFrom.y - pFrom.height / 2) + 8000;
    const x2 = pTo.x + 8000;
    const y2 = (pTo.y + pTo.height / 2) + 8000;

    const dy = Math.max(36, Math.abs(y1 - y2) * 0.45);
    const d = `M ${x1} ${y1} C ${x1} ${y1 - dy}, ${x2} ${y2 + dy}, ${x2} ${y2}`;

    const isDirectUp = activeSkill && e.to === activeSkill.id;
    const isDirectDown = activeSkill && e.from === activeSkill.id;
    const isChainUp = activeSkill && upstreamIds.has(e.from) && (upstreamIds.has(e.to) || e.to === activeSkill.id);
    const isChainDown = activeSkill && (downstreamIds.has(e.from) || e.from === activeSkill.id) && downstreamIds.has(e.to);
    const isHighlighted = isDirectUp || isDirectDown || isChainUp || isChainDown;
    const isDimmed = activeSkill && !isHighlighted;

    const cls = [
      'st-connector',
      e.kind === 'milestone' ? 'is-milestone-edge' : '',
      e.kind === 'future-support' ? 'is-future-edge' : '',
      isDirectUp || isChainUp ? 'is-support-highlight' : '',
      isDirectDown || isChainDown ? 'is-growth-highlight' : '',
      isDimmed ? 'dimmed' : ''
    ].filter(Boolean).join(' ');

    svgHtml += `<path d="${d}" class="${cls}" />`;
  });
  edgesSvgEl.innerHTML = svgHtml;

  // 3. Schwebende Filter- & Navigationsleiste (kompakt, damit der Canvas frei zoom- und verschiebbar bleibt)
  const gradeOptions = [
    `<option value="all" ${skilltreeLevelFilter === 'all' ? 'selected' : ''}>Gesamter Baum (Kl. 5 → Q2)</option>`,
    ...[5, 6, 7, 8, 9, 10, 11, 12, 13].map(g =>
      `<option value="${g}" ${skilltreeLevelFilter === g ? 'selected' : ''}>Bis Levelgrenze ${getSkilltreeGradeLabel(g)}</option>`
    )
  ].join('');

  const domains = appData.nodes.filter(n => n.level === 1);
  const domainPills = [
    `<button type="button" class="st-pill-btn ${skilltreeDomainFilter === 'all' ? 'active' : ''}" onclick="skilltreeDomainFilter='all'; renderSkilltreeView(true);">Alle Säulen</button>`,
    ...domains.map(d => `
      <button type="button" class="st-pill-btn ${skilltreeDomainFilter === d.id ? 'active' : ''}"
              onclick="skilltreeDomainFilter='${d.id}'; renderSkilltreeView(true);">
        <span class="st-dot" style="background:${d.color}"></span>${d.title}
      </button>
    `)
  ].join('');

  hudEl.innerHTML = `
    <div class="st-hud-row">
      <div class="st-hud-pills">${domainPills}</div>
      <div class="st-hud-controls">
        <select class="st-hud-select" title="Ziel-Levelgrenze wählen" onchange="skilltreeLevelFilter = this.value === 'all' ? 'all' : parseInt(this.value, 10); selectedSkillId = null; renderSkilltreeView(true);">
          ${gradeOptions}
        </select>
        <button type="button" class="st-hud-action-btn" onclick="focusSkilltreeGrade(5)" title="Zu den Wurzeln (Klasse 5) springen">↓ Wurzeln (Kl. 5)</button>
        <button type="button" class="st-hud-action-btn" onclick="focusSkilltreeOverview()" title="Gesamten Baum einpassen">⌂ Gesamtbaum</button>
      </div>
    </div>
    <div class="st-hud-subrow">
      <span><strong>Wachstum ↑:</strong> Wurzeln unten (Kl. 5) → Levelgrenzen → zukünftige Grundlagen darüber</span>
      <span class="st-hud-legend">
        <span><i class="st-leg-dot is-sup"></i> Tragende Stütze (darunter)</span>
        <span><i class="st-leg-dot is-gro"></i> Zukünftige Grundlage (darüber)</span>
      </span>
    </div>
  `;

  // 4. Schwebender Inspektor für den ausgewählten Skill
  if (activeSkill && stInspectorOpen) {
    const reqItems = (activeSkill.requires || []).map(id => itemMap.get(id)).filter(Boolean);
    const unlItems = (activeSkill.unlocks || []).map(id => itemMap.get(id)).filter(Boolean);
    const descText = activeSkill.text && activeSkill.text.trim()
      ? formatWikiText(activeSkill.text, 260)
      : `<p style="color:var(--text-secondary);">Struktur- und Voraussetzungsknoten im Lernbaum.</p>`;

    inspEl.classList.remove('hidden');
    inspEl.style.setProperty('--st-color', activeSkill.color || '#2B6CB0');
    inspEl.innerHTML = `
      <div class="st-insp-top">
        <span class="st-insp-tag">${activeSkill.isMilestone ? 'Levelgrenze' : (activeSkill.isFuture ? 'Zukünftige Grundlage' : 'Lernbaustein')} · ${getSkilltreeShortGrade(activeSkill.minGrade)}</span>
        <div class="st-insp-btns">
          <button type="button" class="st-icon-btn" onclick="focusSkilltreeNode('${activeSkill.id}', 0.9)" title="Auf diesen Baustein zentrieren">◎</button>
          <button type="button" class="st-icon-btn" onclick="stInspectorOpen=false; document.getElementById('stFloatingInspector').classList.add('hidden');" title="Inspektor ausblenden">&times;</button>
        </div>
      </div>
      <h3>${activeSkill.title}</h3>
      <div class="st-insp-desc">${descText}</div>

      <div class="st-insp-section">
        <div class="st-insp-label">▼ Tragende Stützen darunter (${reqItems.length})</div>
        <div class="st-chip-list">
          ${reqItems.length > 0
            ? reqItems.map(r => `<button type="button" class="st-link-chip is-sup" onclick="selectedSkillId='${r.id}'; renderSkilltreeView(false); focusSkilltreeNode('${r.id}', 0.85);">▼ ${r.title} (${getSkilltreeShortGrade(r.minGrade)})</button>`).join('')
            : `<span class="st-muted">Primäre Wurzel am Boden des Baums</span>`}
        </div>
      </div>

      <div class="st-insp-section">
        <div class="st-insp-label">▲ Darauf aufbauende Grundlagen darüber (${unlItems.length})</div>
        <div class="st-chip-list">
          ${unlItems.length > 0
            ? unlItems.map(u => `<button type="button" class="st-link-chip is-gro" onclick="selectedSkillId='${u.id}'; renderSkilltreeView(false); focusSkilltreeNode('${u.id}', 0.85);">▲ ${u.title} (${getSkilltreeShortGrade(u.minGrade)})</button>`).join('')
            : `<span class="st-muted">Oberste Ausbaustufe in der aktuellen Auswahl</span>`}
        </div>
      </div>

      ${!activeSkill.isMilestone
        ? `<button type="button" class="btn-primary st-open-wiki-btn" onclick="switchAppView('wissensraum'); jumpToNode('${activeSkill.id}');">Im Wissensraum öffnen ↗</button>`
        : ''}
    `;
  } else {
    inspEl.classList.add('hidden');
  }

  renderMath(nodesLayerEl);
  renderMath(inspEl);

  const indicator = document.getElementById('zoom-indicator');
  if (indicator && activeAppView === 'skilltree') {
    indicator.textContent = activeSkill ? `Skilltree · ${activeSkill.title}` : 'Skilltree (Kl. 5 → Q2)';
  }

  if (resetCamera || !stHasInitializedCamera) {
    stHasInitializedCamera = true;
    focusSkilltreeOverview();
  } else {
    updateStTransform();
  }
}
