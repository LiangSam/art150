(() => {
  const data = window.ART150_DATA || [];
  const STORAGE_THEME = "art150_theme";
  const STORAGE_SEEN = "art150_seen";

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
  let activeChapter = null; // null = show all chapters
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
  const navDesktop = document.getElementById("chapter-nav-desktop");
  const navMobile = document.getElementById("chapter-nav-mobile");
  const drawer = document.getElementById("chapter-drawer");
  const drawerOpenBtn = document.getElementById("drawer-open-btn");
  const catalogEl = document.getElementById("catalog-container");
  const searchInput = document.getElementById("search-input");
  const searchClear = document.getElementById("search-clear");
  const resultCount = document.getElementById("result-count");
  const seenCountEl = document.getElementById("seen-count");
  const totalCountEl = document.getElementById("total-count");
  const statTotal = document.getElementById("stat-total");
  const statCommons = document.getElementById("stat-commons");
  const statPlacard = document.getElementById("stat-placard");
  const statChapters = document.getElementById("stat-chapters");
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
  const lbZoomBtn = document.getElementById("lb-zoom-btn");

  function saveSeen() {
    try {
      localStorage.setItem(STORAGE_SEEN, JSON.stringify([...seenSet]));
    } catch {}
    seenCountEl.textContent = seenSet.size;
  }

  function updateStats() {
    const withImg = flatArtworks.filter((a) => a.commons && a.commons.imageUrl).length;
    totalCountEl.textContent = flatArtworks.length;
    seenCountEl.textContent = seenSet.size;
    statTotal.textContent = flatArtworks.length;
    statCommons.textContent = withImg;
    statPlacard.textContent = flatArtworks.length - withImg;
    statChapters.textContent = data.length;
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
      <span class="nav-count">${flatArtworks.length}</span>
    </button>`;

    data.forEach((ch) => {
      const isAct = activeChapter === ch.chapter ? "active" : "";
      html += `<button type="button" class="nav-item ${isAct}" data-chapter="${ch.chapter}">
        <span class="nav-num">${ch.chapter}</span>
        <span class="nav-title" title="${escapeHtml(ch.title)}">${escapeHtml(ch.title)}</span>
        <span class="nav-count">${ch.artworks.length}</span>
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
        window.scrollTo({ top: activeChapter === null ? 0 : document.getElementById("gallery-main").offsetTop - 70, behavior: "smooth" });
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
    return `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`;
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
            ${ch.subtitle ? `<span class="ch-sub">${escapeHtml(ch.subtitle)}</span>` : ""}
          </div>
          ${ch.years ? `<span class="ch-years">${escapeHtml(ch.years)} · ${matched.length} 件</span>` : `<span class="ch-years">${matched.length} 件</span>`}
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
            <span class="placard-tag">馆藏展签</span>
            <span class="placard-title">${escapeHtml(art.titleZh)}</span>
            <span class="placard-note">Commons 暂无开放授权图</span>
          </div>`;
        }

        const primaryUrl = art.commons?.commonsPage || art.sourceUrl || buildSearchUrls(art).commons;
        const badgeHtml = hasImg
          ? `<span class="badge-commons">Commons · ${escapeHtml((art.commons.license || "开放许可").slice(0, 18))}</span>`
          : `<span class="badge-link">版权/未收录</span>`;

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
          <footer class="art-footer">
            ${badgeHtml}
            <a class="footer-ext" href="${escapeHtml(primaryUrl)}" target="_blank" rel="noopener">${hasImg ? "原图页" : "去查看"} ↗</a>
          </footer>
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
    resultCount.textContent = `当前显示 ${currentVisibleList.length} 件`;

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

    // Attach image error fallback so broken thumbnails turn into graceful placards
    catalogEl.querySelectorAll(".card-media img").forEach((img) => {
      img.addEventListener("error", () => {
        const card = img.closest(".art-card");
        const title = card?.querySelector(".art-title")?.textContent || "作品图片加载失败";
        const placeholder = document.createElement("div");
        placeholder.className = "placard";
        placeholder.innerHTML = `<span class="placard-tag">加载失败</span><span class="placard-title">${escapeHtml(title)}</span><span class="placard-note">点击卡片打开原链接查看</span>`;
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

  function renderLightboxItem(idx) {
    if (idx < 0 || idx >= currentVisibleList.length) return;
    currentLbIndex = idx;
    const art = currentVisibleList[idx];
    const hasImg = Boolean(art.commons && art.commons.imageUrl);
    lbStage.classList.remove("zoomed");

    lbIndex.textContent = `${art.id}  ·  ${idx + 1} / ${currentVisibleList.length}`;
    lbTitle.textContent = art.titleZh;
    lbTitleEn.textContent = art.titleEn && art.titleEn !== art.titleZh ? art.titleEn : "";
    lbArtist.textContent = art.artist || "";
    lbYear.textContent = art.year ? `创作于 ${art.year}` : "";
    lbChapter.textContent = `第 ${art.chapter} 章：${art.chapterTitle}`;
    lbLicense.textContent = hasImg ? (art.commons.license || "Wikimedia Commons") : "受版权保护 / 未在 Commons 收录";
    lbSeenBtn.setAttribute("aria-pressed", String(seenSet.has(art.id)));

    if (hasImg) {
      const highRes = art.commons.fullUrl || art.commons.imageUrl;
      lbMediaWrap.innerHTML = `<img src="${escapeHtml(art.commons.imageUrl)}" alt="${escapeHtml(art.titleZh)}" title="点击放大 / 还原">`;
      const img = lbMediaWrap.querySelector("img");
      img.addEventListener("click", () => {
        const zoomed = lbStage.classList.toggle("zoomed");
        if (zoomed && img.src !== highRes) {
          img.src = highRes;
        }
      });
      lbZoomBtn.hidden = false;
    } else {
      lbMediaWrap.innerHTML = `<div class="lb-placard">
        <span class="placard-tag">馆藏展签 · 暂无 Commons 授权图</span>
        <h2>${escapeHtml(art.titleZh)}</h2>
        <p>${escapeHtml(art.titleEn || "")}<br>${escapeHtml(art.artist || "")}${art.year ? ` (${escapeHtml(art.year)})` : ""}</p>
        <p style="margin-top:12px;font-size:12px;">出于版权合规考虑，本页仅直接展示 Wikimedia Commons 开放许可图片。请点击下方链接前往官方馆藏页、维基百科或 Google Arts &amp; Culture 查看。</p>
      </div>`;
      lbZoomBtn.hidden = true;
    }

    const searchUrls = buildSearchUrls(art);
    const links = [];
    if (art.commons?.commonsPage) {
      links.push(`<a href="${escapeHtml(art.commons.commonsPage)}" target="_blank" rel="noopener">Wikimedia Commons 原文件与许可 ↗</a>`);
    }
    if (art.commons?.fullUrl) {
      links.push(`<a href="${escapeHtml(art.commons.fullUrl)}" target="_blank" rel="noopener">查看原始大图 ↗</a>`);
    }
    if (art.sourceUrl) {
      const label = art.sourceUrl.includes("wikipedia.org") ? "Wikipedia 条目" : "馆藏/参考页面";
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
  drawerOpenBtn.addEventListener("click", () => drawer.showModal());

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
  lbZoomBtn.addEventListener("click", () => {
    const zoomed = lbStage.classList.toggle("zoomed");
    const art = currentVisibleList[currentLbIndex];
    const img = lbMediaWrap.querySelector("img");
    if (zoomed && img && art?.commons?.fullUrl && img.src !== art.commons.fullUrl) {
      img.src = art.commons.fullUrl;
    }
  });

  // Keyboard shortcuts when lightbox is open
  lightbox.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" && currentLbIndex > 0) {
      e.preventDefault();
      renderLightboxItem(currentLbIndex - 1);
    } else if (e.key === "ArrowRight" && currentLbIndex < currentVisibleList.length - 1) {
      e.preventDefault();
      renderLightboxItem(currentLbIndex + 1);
    } else if (e.key.toLowerCase() === "b") {
      const art = currentVisibleList[currentLbIndex];
      if (art) toggleSeen(art.id);
    }
  });

  // Reset returnValue cleanly on close
  lightbox.addEventListener("close", () => {
    lightbox.returnValue = "";
  });

  // Init
  updateStats();
  renderNav(navDesktop);
  renderNav(navMobile);
  renderGallery();
})();
