(() => {
  const data = window.ART150_DATA || [];
  const STORAGE_THEME = "art150_theme";
  const STORAGE_SEEN = "art150_seen";
  const STORAGE_RAIL = "art150_rail_collapsed";

  // Concise chapter names for clean sidebar navigation (no ellipsis truncation)
  const SHORT_TITLES = {
    0: "导论：你在看什么",
    1: "泉，1917",
    2: "前印象派",
    3: "印象派",
    4: "后印象派",
    5: "塞尚：吾人之父",
    6: "原始主义 / 野兽派",
    7: "立体主义",
    8: "未来主义",
    9: "康定斯基与青骑士",
    10: "至上主义 / 构成主义",
    11: "新造型主义：网格",
    12: "包豪斯",
    13: "达达主义",
    14: "超现实主义",
    15: "抽象表现主义",
    16: "波普艺术",
    17: "观念与行为艺术",
    18: "极简主义",
    19: "后现代主义",
    20: "今日艺术",
  };

  // Build flat lookup list
  const flatArtworks = [];
  data.forEach((ch) => {
    ch.artworks.forEach((art) => {
      flatArtworks.push({ ...art, chapterTitle: ch.title, chapterYears: ch.years });
    });
  });

  // State
  let activeFilter = "all";
  let searchQuery = "";
  let activeChapter = null;
  let compactMode = false;
  let seenSet = new Set();
  let currentVisibleList = [];
  let currentLbIndex = -1;

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_SEEN) || "[]");
    if (Array.isArray(saved)) seenSet = new Set(saved);
  } catch {}

  // Theme init
  const root = document.documentElement;
  const savedTheme = localStorage.getItem(STORAGE_THEME);
  if (savedTheme === "dark" || (!savedTheme && window.matchMedia("(prefers-color-scheme: dark)").matches)) {
    root.dataset.theme = "dark";
  }

  // Fallback for <dialog closedby="any"> on browsers without support (Safari)
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      let pressedOutside = false;
      dialog.addEventListener("pointerdown", (e) => {
        pressedOutside = isOutside(e, dialog);
      });
      dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && isOutside(e, dialog)) dialog.close();
      });
    });
  }

  // DOM refs
  const appShell = document.getElementById("app-shell");
  const sidebarToggleBtn = document.getElementById("sidebar-toggle-btn");
  const navDesktop = document.getElementById("chapter-nav-desktop");
  const navMobile = document.getElementById("chapter-nav-mobile");
  const drawer = document.getElementById("chapter-drawer");
  const catalogEl = document.getElementById("catalog-container");
  const searchInput = document.getElementById("search-input");
  const searchClear = document.getElementById("search-clear");
  const seenCountEl = document.getElementById("seen-count");
  const statTotal = document.getElementById("stat-total");
  const statCommons = document.getElementById("stat-commons");
  const statPlacard = document.getElementById("stat-placard");
  const themeToggle = document.getElementById("theme-toggle");
  const densityToggle = document.getElementById("density-toggle");
  const brandHome = document.getElementById("brand-home");

  // Lightbox refs
  const lightbox = document.getElementById("lightbox");
  const lbIndex = document.getElementById("lb-index");
  const lbTitle = document.getElementById("lb-title");
  const lbTitleEn = document.getElementById("lb-title-en");
  const lbArtist = document.getElementById("lb-artist");
  const lbYear = document.getElementById("lb-year");
  const lbChapter = document.getElementById("lb-chapter");
  const lbLicense = document.getElementById("lb-license");
  const lbMediaWrap = document.getElementById("lb-media-wrap");
  const lbLinks = document.getElementById("lb-links");
  const lbStage = document.getElementById("lb-stage");
  const lbPrev = document.getElementById("lb-prev");
  const lbNext = document.getElementById("lb-next");
  const lbSeenBtn = document.getElementById("lb-seen-btn");
  const lbZoomGroup = document.getElementById("lb-zoom-group");
  const lbZoomOut = document.getElementById("lb-zoom-out");
  const lbZoomIn = document.getElementById("lb-zoom-in");
  const lbZoomReset = document.getElementById("lb-zoom-reset");

  // Collapsible sidebar state init (desktop)
  if (localStorage.getItem(STORAGE_RAIL) === "1") {
    appShell.classList.add("rail-collapsed");
    sidebarToggleBtn.setAttribute("aria-expanded", "false");
  }

  sidebarToggleBtn.addEventListener("click", () => {
    if (window.innerWidth <= 900) {
      drawer.showModal();
    } else {
      const collapsed = appShell.classList.toggle("rail-collapsed");
      sidebarToggleBtn.setAttribute("aria-expanded", String(!collapsed));
      localStorage.setItem(STORAGE_RAIL, collapsed ? "1" : "0");
    }
  });

  function saveSeen() {
    try {
      localStorage.setItem(STORAGE_SEEN, JSON.stringify([...seenSet]));
    } catch {}
    seenCountEl.textContent = seenSet.size;
  }

  function updateStats() {
    const withImg = flatArtworks.filter((a) => a.commons && a.commons.imageUrl).length;
    statTotal.textContent = flatArtworks.length;
    statCommons.textContent = withImg;
    statPlacard.textContent = flatArtworks.length - withImg;
    seenCountEl.textContent = seenSet.size;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function buildSearchUrls(art) {
    const q = [art.titleEn || art.titleZh, (art.artist || "").split(/[,，]/)[0]].filter(Boolean).join(" ");
    return {
      commons: `https://commons.wikimedia.org/w/index.php?search=${encodeURIComponent(q)}&title=Special:MediaSearch&type=image`,
      googleArts: `https://artsandculture.google.com/search?q=${encodeURIComponent(q)}`,
      googleImg: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}`,
    };
  }

  function renderNav(target) {
    const allActive = activeChapter === null ? "active" : "";
    let html = `<button type="button" class="nav-item ${allActive}" data-chapter="all">
      <span class="nav-num">全</span>
      <span class="nav-title">全部章节</span>
    </button>`;

    data.forEach((ch) => {
      const isAct = activeChapter === ch.chapter ? "active" : "";
      const shortName = SHORT_TITLES[ch.chapter] || ch.title;
      html += `<button type="button" class="nav-item ${isAct}" data-chapter="${ch.chapter}" title="${escapeHtml(ch.title)}">
        <span class="nav-num">${ch.chapter}</span>
        <span class="nav-title">${escapeHtml(shortName)}</span>
      </button>`;
    });
    target.innerHTML = html;

    target.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.dataset.chapter;
        activeChapter = val === "all" ? null : Number(val);
        renderNav(navDesktop);
        renderNav(navMobile);
        renderGallery();
        if (drawer.open) drawer.close();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });
  }

  function matchesFilter(art) {
    const hasImg = Boolean(art.commons && art.commons.imageUrl);
    if (activeFilter === "with-image" && !hasImg) return false;
    if (activeFilter === "no-image" && hasImg) return false;
    if (activeFilter === "bookmarked" && !seenSet.has(art.id)) return false;

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const hay = `${art.id} ${art.titleZh} ${art.titleEn} ${art.artist} ${art.year} ${art.chapterTitle}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function bookmarkIconSvg() {
    return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`;
  }

  function renderGallery() {
    currentVisibleList = [];
    const chaptersToRender = activeChapter === null ? data : data.filter((c) => c.chapter === activeChapter);
    let html = "";
    let imgRenderCount = 0;

    chaptersToRender.forEach((ch) => {
      const matched = ch.artworks
        .map((a) => ({ ...a, chapterTitle: ch.title, chapterYears: ch.years }))
        .filter(matchesFilter);
      if (matched.length === 0) return;

      html += `<section class="chapter-section" id="ch-${ch.chapter}">
        <div class="chapter-heading">
          <div class="chapter-heading-left">
            <span class="ch-badge">第 ${ch.chapter} 章</span>
            <h2>${escapeHtml(ch.title)}</h2>
          </div>
          ${ch.years ? `<span class="ch-years">${escapeHtml(ch.years)}</span>` : ""}
        </div>
        <div class="art-grid">`;

      matched.forEach((art) => {
        const listIdx = currentVisibleList.length;
        currentVisibleList.push(art);
        const isSeen = seenSet.has(art.id);
        const hasImg = Boolean(art.commons && art.commons.imageUrl);
        let mediaHtml = "";

        if (hasImg) {
          imgRenderCount++;
          const priorityAttr = imgRenderCount <= 2 ? 'fetchpriority="high"' : 'loading="lazy"';
          mediaHtml = `<img src="${escapeHtml(art.commons.imageUrl)}" alt="${escapeHtml(art.titleZh)} - ${escapeHtml(art.artist)}" ${priorityAttr} decoding="async">`;
          if (art.sensitive) {
            mediaHtml += `<span class="sensitive-mask"><span>比较生猛，慎点！</span><button type="button" class="sensitive-btn" data-open-idx="${listIdx}">点击查看原图</button></span>`;
          }
        } else {
          mediaHtml = `<div class="placard">
            ${art.year ? `<span class="placard-year">${escapeHtml(art.year)}</span>` : ""}
            <span class="placard-note">版权受限 · 点开查看链接</span>
          </div>`;
        }

        html += `<article class="art-card ${isSeen ? "is-seen" : ""}" data-id="${escapeHtml(art.id)}">
          <div class="card-media ${art.sensitive && hasImg ? "is-sensitive" : ""}" data-open-idx="${listIdx}" role="button" tabindex="0" aria-label="查看《${escapeHtml(art.titleZh)}》大图与详情">
            ${mediaHtml}
            <span class="card-index">${escapeHtml(art.id)}</span>
            <button type="button" class="card-seen-btn" data-toggle-seen="${escapeHtml(art.id)}" aria-pressed="${isSeen}" aria-label="标记《${escapeHtml(art.titleZh)}》已看/书签" title="标记已看/书签">${bookmarkIconSvg()}</button>
          </div>
          <div class="card-body">
            <h3 class="art-title"><button type="button" class="art-title-btn" data-open-idx="${listIdx}">${escapeHtml(art.titleZh)}</button></h3>
            ${art.titleEn && art.titleEn !== art.titleZh ? `<p class="art-title-en" title="${escapeHtml(art.titleEn)}">${escapeHtml(art.titleEn)}</p>` : ""}
            <p class="art-meta">${escapeHtml(art.artist || "佚名")}${art.year ? ` · ${escapeHtml(art.year)}` : ""}</p>
          </div>
        </article>`;
      });

      html += `</div></section>`;
    });

    if (!html) {
      html = `<div class="empty-state">
        <strong>没有找到匹配的作品</strong>
        试试清空搜索词，或切换上方的筛选条件。
      </div>`;
    }

    catalogEl.innerHTML = html;

    // Bind card interactions
    catalogEl.querySelectorAll("[data-open-idx]").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.target.closest("[data-toggle-seen]")) return;
        e.stopPropagation();
        openLightbox(Number(el.dataset.openIdx));
      });
      if (el.getAttribute("role") === "button") {
        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openLightbox(Number(el.dataset.openIdx));
          }
        });
      }
    });

    catalogEl.querySelectorAll("[data-toggle-seen]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleSeen(btn.dataset.toggleSeen, btn);
      });
    });

    // Graceful fallback if a Wikimedia thumbnail fails to load
    catalogEl.querySelectorAll(".card-media img").forEach((img) => {
      img.addEventListener("error", () => {
        const placeholder = document.createElement("div");
        placeholder.className = "placard";
        placeholder.innerHTML = `<span class="placard-note">加载失败 · 点开查看原链接</span>`;
        img.replaceWith(placeholder);
      }, { once: true });
    });
  }

  function toggleSeen(id, cardBtn) {
    if (seenSet.has(id)) seenSet.delete(id);
    else seenSet.add(id);
    saveSeen();

    const isSeen = seenSet.has(id);
    const card = catalogEl.querySelector(`.art-card[data-id="${CSS.escape(id)}"]`);
    if (card) {
      card.classList.toggle("is-seen", isSeen);
      const b = cardBtn || card.querySelector(".card-seen-btn");
      if (b) b.setAttribute("aria-pressed", String(isSeen));
    }
    if (currentLbIndex >= 0 && currentVisibleList[currentLbIndex]?.id === id) {
      lbSeenBtn.setAttribute("aria-pressed", String(isSeen));
    }
    if (activeFilter === "bookmarked") {
      renderGallery();
    }
  }

  // Lightbox zoom & drag-to-pan state
  const MIN_ZOOM = 1;
  const MAX_ZOOM = 4;
  let lbZoom = 1;
  let baseImgWidth = 0;
  let lbDidDrag = false;
  let panState = null;

  function applyZoom(nextZoom, centerAnchor = true) {
    const art = currentVisibleList[currentLbIndex];
    const img = lbMediaWrap.querySelector("img");
    if (!art || !img) return;

    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(nextZoom * 100) / 100));
    const prevZoom = lbZoom;
    lbZoom = clamped;
    const isZoomed = lbZoom > 1.001;

    lbZoomReset.textContent = `${Math.round(lbZoom * 100)}%`;
    lbZoomOut.disabled = lbZoom <= MIN_ZOOM;
    lbZoomIn.disabled = lbZoom >= MAX_ZOOM;

    if (!isZoomed) {
      lbStage.classList.remove("zoomed", "is-dragging");
      img.style.width = "";
      img.style.height = "";
      lbStage.scrollLeft = 0;
      lbStage.scrollTop = 0;
      return;
    }

    // Capture base rendered width when leaving 100%
    if (prevZoom <= 1.001 || !baseImgWidth) {
      baseImgWidth = img.getBoundingClientRect().width || img.naturalWidth || 600;
    }

    // Upgrade to full original image once zoomed in for crisp detail
    if (art.commons?.fullUrl && img.src !== art.commons.fullUrl) {
      img.src = art.commons.fullUrl;
    }

    // Keep current visual center stable while zooming
    const prevScrollW = lbStage.scrollWidth || lbStage.clientWidth;
    const prevScrollH = lbStage.scrollHeight || lbStage.clientHeight;
    const ratioX = (lbStage.scrollLeft + lbStage.clientWidth / 2) / prevScrollW;
    const ratioY = (lbStage.scrollTop + lbStage.clientHeight / 2) / prevScrollH;

    lbStage.classList.add("zoomed");
    img.style.width = `${Math.round(baseImgWidth * lbZoom)}px`;
    img.style.height = "auto";

    requestAnimationFrame(() => {
      if (centerAnchor) {
        lbStage.scrollLeft = Math.max(0, (lbStage.scrollWidth - lbStage.clientWidth) / 2);
        lbStage.scrollTop = Math.max(0, (lbStage.scrollHeight - lbStage.clientHeight) / 2);
      } else {
        lbStage.scrollLeft = Math.max(0, lbStage.scrollWidth * ratioX - lbStage.clientWidth / 2);
        lbStage.scrollTop = Math.max(0, lbStage.scrollHeight * ratioY - lbStage.clientHeight / 2);
      }
    });
  }

  function stepZoom(delta) {
    applyZoom(lbZoom + delta, lbZoom <= 1.001);
  }

  // Precise zoom via Ctrl/Cmd (or Alt) + scroll wheel (also supports trackpad pinch)
  lbStage.addEventListener("wheel", (e) => {
    if (!e.ctrlKey && !e.metaKey && !e.altKey) return;
    if (!lbMediaWrap.querySelector("img")) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    applyZoom(lbZoom * factor, lbZoom <= 1.001);
  }, { passive: false });

  lbStage.addEventListener("pointerdown", (e) => {
    if (!lbStage.classList.contains("zoomed")) return;
    if (e.target.closest("button")) return;
    if (e.button !== 0) return;
    lbDidDrag = false;
    panState = {
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: lbStage.scrollLeft,
      scrollTop: lbStage.scrollTop,
    };
    lbStage.classList.add("is-dragging");
  });

  window.addEventListener("pointermove", (e) => {
    if (!panState) return;
    const dx = e.clientX - panState.startX;
    const dy = e.clientY - panState.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      lbDidDrag = true;
    }
    lbStage.scrollLeft = panState.scrollLeft - dx;
    lbStage.scrollTop = panState.scrollTop - dy;
  });

  window.addEventListener("pointerup", () => {
    if (!panState) return;
    panState = null;
    lbStage.classList.remove("is-dragging");
  });

  function renderLightboxItem(idx) {
    if (idx < 0 || idx >= currentVisibleList.length) return;
    currentLbIndex = idx;
    const art = currentVisibleList[idx];
    const hasImg = Boolean(art.commons && art.commons.imageUrl);
    lbZoom = 1;
    baseImgWidth = 0;
    lbZoomReset.textContent = "100%";
    lbZoomOut.disabled = true;
    lbZoomIn.disabled = false;
    lbStage.classList.remove("zoomed", "is-dragging");
    lbStage.scrollLeft = 0;
    lbStage.scrollTop = 0;

    lbIndex.textContent = `${art.id}  ·  ${idx + 1} / ${currentVisibleList.length}`;
    lbTitle.textContent = art.titleZh;
    lbTitleEn.textContent = art.titleEn && art.titleEn !== art.titleZh ? art.titleEn : "";
    lbArtist.textContent = art.artist || "";
    lbYear.textContent = art.year ? `创作于 ${art.year}` : "";
    lbChapter.textContent = `第 ${art.chapter} 章：${art.chapterTitle}`;
    lbLicense.textContent = hasImg ? (art.commons.license || "Wikimedia Commons") : "受版权保护 / 未在 Commons 收录";
    lbSeenBtn.setAttribute("aria-pressed", String(seenSet.has(art.id)));

    if (hasImg) {
      lbMediaWrap.innerHTML = `<img src="${escapeHtml(art.commons.imageUrl)}" alt="${escapeHtml(art.titleZh)}" title="点击放大 / 还原；Ctrl/⌘+滚轮精准缩放；放大后可拖动">`;
      const img = lbMediaWrap.querySelector("img");
      img.addEventListener("click", () => {
        if (lbDidDrag) {
          lbDidDrag = false;
          return;
        }
        applyZoom(lbZoom > 1.001 ? 1 : 2, true);
      });
      lbZoomGroup.hidden = false;
    } else {
      lbMediaWrap.innerHTML = `<div class="lb-placard">
        <h2>${escapeHtml(art.titleZh)}</h2>
        <p>${escapeHtml(art.titleEn || "")}<br>${escapeHtml(art.artist || "")}${art.year ? ` (${escapeHtml(art.year)})` : ""}</p>
        <p style="margin-top:12px;font-size:12px;">出于版权合规考虑，本页仅直接展示 Wikimedia Commons 开放许可图片。请点击下方链接前往官方馆藏页、维基百科或 Google Arts &amp; Culture 查看。</p>
      </div>`;
      lbZoomGroup.hidden = true;
    }

    const searchUrls = buildSearchUrls(art);
    const links = [];
    if (art.commons?.commonsPage) {
      links.push(`<a href="${escapeHtml(art.commons.commonsPage)}" target="_blank" rel="noopener">Wikimedia Commons 原文件 ↗</a>`);
    }
    if (art.commons?.fullUrl) {
      links.push(`<a href="${escapeHtml(art.commons.fullUrl)}" target="_blank" rel="noopener">原始大图 ↗</a>`);
    }
    if (art.sourceUrl) {
      const label = art.sourceUrl.includes("wikipedia.org") ? "Wikipedia" : "馆藏页面";
      links.push(`<a href="${escapeHtml(art.sourceUrl)}" target="_blank" rel="noopener">${label} ↗</a>`);
    }
    links.push(`<a href="${escapeHtml(searchUrls.commons)}" target="_blank" rel="noopener">Commons 搜索 ↗</a>`);
    links.push(`<a href="${escapeHtml(searchUrls.googleArts)}" target="_blank" rel="noopener">Google Arts ↗</a>`);
    links.push(`<a href="${escapeHtml(searchUrls.googleImg)}" target="_blank" rel="noopener">Google 图片 ↗</a>`);
    lbLinks.innerHTML = links.join("");

    lbPrev.disabled = idx <= 0;
    lbNext.disabled = idx >= currentVisibleList.length - 1;
  }

  function openLightbox(idx) {
    renderLightboxItem(idx);
    if (!lightbox.open) lightbox.showModal();
  }

  // Events
  themeToggle.addEventListener("click", () => {
    const isDark = root.dataset.theme === "dark";
    if (isDark) {
      delete root.dataset.theme;
      localStorage.setItem(STORAGE_THEME, "light");
    } else {
      root.dataset.theme = "dark";
      localStorage.setItem(STORAGE_THEME, "dark");
    }
  });

  densityToggle.addEventListener("click", () => {
    compactMode = !compactMode;
    catalogEl.classList.toggle("compact", compactMode);
    densityToggle.textContent = compactMode ? "大图视图" : "紧凑视图";
  });

  brandHome.addEventListener("click", (e) => {
    e.preventDefault();
    activeChapter = null;
    activeFilter = "all";
    searchQuery = "";
    searchInput.value = "";
    searchClear.hidden = true;
    document.querySelectorAll(".filter-pills .pill").forEach((p) => {
      p.classList.toggle("active", p.dataset.filter === "all");
    });
    renderNav(navDesktop);
    renderNav(navMobile);
    renderGallery();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  document.querySelectorAll(".filter-pills .pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      activeFilter = pill.dataset.filter;
      document.querySelectorAll(".filter-pills .pill").forEach((p) => p.classList.toggle("active", p === pill));
      renderGallery();
    });
  });

  let searchTimer = null;
  searchInput.addEventListener("input", () => {
    searchClear.hidden = !searchInput.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQuery = searchInput.value.trim();
      renderGallery();
    }, 120);
  });
  searchClear.addEventListener("click", () => {
    searchInput.value = "";
    searchClear.hidden = true;
    searchQuery = "";
    searchInput.focus();
    renderGallery();
  });

  lbPrev.addEventListener("click", () => renderLightboxItem(currentLbIndex - 1));
  lbNext.addEventListener("click", () => renderLightboxItem(currentLbIndex + 1));
  lbSeenBtn.addEventListener("click", () => {
    const art = currentVisibleList[currentLbIndex];
    if (art) toggleSeen(art.id);
  });
  lbZoomOut.addEventListener("click", () => stepZoom(-0.5));
  lbZoomIn.addEventListener("click", () => stepZoom(0.5));
  lbZoomReset.addEventListener("click", () => applyZoom(1, true));

  lightbox.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" && currentLbIndex > 0) {
      e.preventDefault();
      renderLightboxItem(currentLbIndex - 1);
    } else if (e.key === "ArrowRight" && currentLbIndex < currentVisibleList.length - 1) {
      e.preventDefault();
      renderLightboxItem(currentLbIndex + 1);
    } else if (e.code === "Space" && !e.target.closest("button, a, input")) {
      e.preventDefault();
      applyZoom(lbZoom > 1.001 ? 1 : 2, true);
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      stepZoom(0.25);
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      stepZoom(-0.25);
    } else if (e.key === "0") {
      e.preventDefault();
      applyZoom(1, true);
    } else if (e.key.toLowerCase() === "b") {
      const art = currentVisibleList[currentLbIndex];
      if (art) toggleSeen(art.id);
    }
  });

  lightbox.addEventListener("close", () => {
    lightbox.returnValue = "";
  });

  // Init
  updateStats();
  renderNav(navDesktop);
  renderNav(navMobile);
  renderGallery();
})();
