(() => {
  const urlForm = document.getElementById('urlForm');
  const mapUrlInput = document.getElementById('mapUrlInput');
  const pasteBtn = document.getElementById('pasteBtn');
  const clearBtn = document.getElementById('clearBtn');
  const submitBtn = document.getElementById('submitBtn');
  const btnLabel = submitBtn.querySelector('.btn-label');
  const btnSpinner = submitBtn.querySelector('.spinner');

  const statusBanner = document.getElementById('statusBanner');
  const resultSection = document.getElementById('resultSection');
  const sourceTypeBadge = document.getElementById('sourceTypeBadge');
  const dimensionsBadge = document.getElementById('dimensionsBadge');
  const resolutionGroup = document.getElementById('resolutionGroup');
  const imageLoader = document.getElementById('imageLoader');
  const previewImage = document.getElementById('previewImage');
  const zoomHintBtn = document.getElementById('zoomHintBtn');
  const lightboxModal = document.getElementById('lightboxModal');
  const lightboxImage = document.getElementById('lightboxImage');
  const directUrlOutput = document.getElementById('directUrlOutput');
  const copyUrlBtn = document.getElementById('copyUrlBtn');
  const downloadBtn = document.getElementById('downloadBtn');
  const openTabBtn = document.getElementById('openTabBtn');

  const historySection = document.getElementById('historySection');
  const historyGrid = document.getElementById('historyGrid');
  const clearHistoryBtn = document.getElementById('clearHistoryBtn');

  const howItWorksBtn = document.getElementById('howItWorksBtn');
  const settingsBtn = document.getElementById('settingsBtn');
  const howModal = document.getElementById('howModal');
  const settingsModal = document.getElementById('settingsModal');
  const customProxyInput = document.getElementById('customProxyInput');
  const saveProxyBtn = document.getElementById('saveProxyBtn');
  const resetProxyBtn = document.getElementById('resetProxyBtn');
  const toastEl = document.getElementById('toast');

  const STORAGE_HISTORY = 'mapsnap_history_v1';
  const STORAGE_PROXY = 'mapsnap_custom_proxy_v1';

  let currentBaseImageUrl = '';
  let currentSupportsResize = true;
  let currentResolution = 'w1920';
  let toastTimer = null;

  const SAMPLE_URLS = {
    'photo-id': 'https://www.google.com/maps/place/Taj+Mahal/@27.1751448,78.0421422,3a,75y,90t/data=!3m8!1e2!3m6!1sAF1QipN4_0V5vQ9y9Z3V5s6z9z8z7z6z5z4z3z2z1z0!2e10!3e12!6shttps:%2F%2Flh5.googleusercontent.com%2Fp%2FAF1QipM4gn5qR89yKQiYbf2v8V2Mt-u27-8xlwgzbG3J%3Dw203-h152-k-no!7i4032!8i3024',
    'usercontent': 'https://lh5.googleusercontent.com/p/AF1QipM4gn5qR89yKQiYbf2v8V2Mt-u27-8xlwgzbG3J=w203-h152-k-no',
    'streetview': 'https://www.google.com/maps/@27.173891,78.042068,3a,75y,340.5h,95.2t/data=!3m6!1e1!3m4!1s7Q2x9rZ1vN0mK8pL3jW6qw!2e0!7i16384!8i8192'
  };

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2600);
  }

  function showStatus(message, type = 'info') {
    statusBanner.textContent = message;
    statusBanner.className = `status-banner ${type}`;
    statusBanner.classList.remove('hidden');
  }

  function hideStatus() {
    statusBanner.classList.add('hidden');
  }

  function setLoading(isLoading) {
    submitBtn.disabled = isLoading;
    btnLabel.textContent = isLoading ? 'Fetching...' : 'Preview Photo';
    btnSpinner.classList.toggle('hidden', !isLoading);
  }

  function updateInputButtons() {
    const hasVal = mapUrlInput.value.trim().length > 0;
    pasteBtn.classList.toggle('hidden', hasVal);
    clearBtn.classList.toggle('hidden', !hasVal);
  }

  // Strip sizing suffix from googleusercontent.com / ggpht.com URLs
  function normalizeGoogleUserContent(url) {
    try {
      const u = new URL(url);
      if (!/(googleusercontent\.com|ggpht\.com)$/i.test(u.hostname)) {
        return null;
      }
      // Remove trailing =w...-h... or =s... parameters on path
      const cleanPath = u.pathname.replace(/=[^/]+$/, '');
      return `${u.origin}${cleanPath}`;
    } catch {
      return null;
    }
  }

  function applyResolution(baseUrl, resCode, supportsResize) {
    if (!supportsResize) return baseUrl;
    return `${baseUrl}=${resCode}`;
  }

  // Parse Google Maps URLs directly in the browser without any backend
  function parseMapsUrlLocally(rawUrl) {
    const decoded = decodeURIComponent(rawUrl);

    // 1. Direct googleusercontent / ggpht URL
    const directClean = normalizeGoogleUserContent(rawUrl);
    if (directClean) {
      return {
        type: 'Google UserContent Image',
        baseUrl: directClean,
        supportsResize: true
      };
    }

    // 2. Embedded !6shttps://lh...googleusercontent.com/... inside Maps URL
    const embeddedCdnMatch = decoded.match(/!6s(https?:\/\/[^!]+)/i);
    if (embeddedCdnMatch) {
      const cleanEmbedded = normalizeGoogleUserContent(embeddedCdnMatch[1]);
      if (cleanEmbedded) {
        return {
          type: 'Google Maps Photo',
          baseUrl: cleanEmbedded,
          supportsResize: true
        };
      }
    }

    // 3. Google Maps Photo ID (!1sAF1Qip... or !1sCIHM...)
    const photoIdMatch = decoded.match(/!1s((?:AF1Qip|CIHM)[A-Za-z0-9_-]+)/);
    if (photoIdMatch) {
      return {
        type: 'Google Maps Photo ID',
        baseUrl: `https://lh3.googleusercontent.com/p/${photoIdMatch[1]}`,
        supportsResize: true
      };
    }

    // 4. Street View Panorama ID (!1s<panoid>!2e0 or panoid=<id>)
    const svParamMatch = decoded.match(/[?&]panoid=([A-Za-z0-9_-]+)/);
    const svDataMatch = decoded.match(/!1s([A-Za-z0-9_-]{18,44})!2e0/);
    const panoId = svParamMatch?.[1] || svDataMatch?.[1];
    if (panoId) {
      return {
        type: 'Street View Panorama',
        baseUrl: `https://cbks0.google.com/cbk?output=thumbnail&w=1200&h=600&panoid=${encodeURIComponent(panoId)}`,
        supportsResize: false
      };
    }

    return null;
  }

  // Fallback for short links (maps.app.goo.gl) or place URLs via CORS proxy
  async function resolveViaProxy(targetUrl) {
    const customProxy = localStorage.getItem(STORAGE_PROXY);
    const proxies = [];

    if (customProxy) {
      proxies.push({
        url: `${customProxy}${encodeURIComponent(targetUrl)}`,
        kind: 'raw_or_json'
      });
    }

    proxies.push(
      { url: `https://api.allorigins.win/get?url=${encodeURIComponent(targetUrl)}`, kind: 'allorigins' },
      { url: `https://corsproxy.io/?url=${encodeURIComponent(targetUrl)}`, kind: 'html' }
    );

    let lastError = null;
    for (const proxy of proxies) {
      try {
        const res = await fetch(proxy.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        let html = '';
        if (proxy.kind === 'allorigins') {
          const json = await res.json();
          html = json.contents || '';
        } else if (proxy.kind === 'raw_or_json') {
          const text = await res.text();
          try {
            const parsed = JSON.parse(text);
            html = parsed.contents || parsed.html || parsed.image || text;
          } catch {
            html = text;
          }
        } else {
          html = await res.text();
        }

        // If custom proxy returned a direct image URL
        if (/^https?:\/\/.+\.(jpg|jpeg|png|webp)/i.test(html.trim()) || normalizeGoogleUserContent(html.trim())) {
          const clean = normalizeGoogleUserContent(html.trim());
          return {
            type: 'Resolved Maps Photo',
            baseUrl: clean || html.trim(),
            supportsResize: Boolean(clean)
          };
        }

        // Parse HTML for og:image or embedded googleusercontent URL
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const ogImage = doc.querySelector('meta[property="og:image"]')?.getAttribute('content');

        if (ogImage) {
          const cleanOg = normalizeGoogleUserContent(ogImage);
          return {
            type: 'Resolved Share Link',
            baseUrl: cleanOg || ogImage,
            supportsResize: Boolean(cleanOg)
          };
        }

        const cdnMatch = html.match(/https:\/\/lh[3-6]\.googleusercontent\.com\/p\/[A-Za-z0-9_-]+/);
        if (cdnMatch) {
          return {
            type: 'Resolved Share Link',
            baseUrl: cdnMatch[0],
            supportsResize: true
          };
        }
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('Could not resolve this Google Maps link.');
  }

  function renderPreview(result) {
    currentBaseImageUrl = result.baseUrl;
    currentSupportsResize = result.supportsResize;

    sourceTypeBadge.textContent = result.type;
    resolutionGroup.classList.toggle('hidden', !currentSupportsResize);
    resultSection.classList.remove('hidden');

    loadImageAtCurrentResolution();
  }

  function loadImageAtCurrentResolution() {
    const finalUrl = applyResolution(currentBaseImageUrl, currentResolution, currentSupportsResize);
    directUrlOutput.value = finalUrl;
    openTabBtn.href = finalUrl;

    dimensionsBadge.textContent = 'Loading size...';
    imageLoader.classList.remove('hidden');
    previewImage.classList.add('hidden');
    zoomHintBtn.classList.add('hidden');

    previewImage.onload = () => {
      imageLoader.classList.add('hidden');
      previewImage.classList.remove('hidden');
      zoomHintBtn.classList.remove('hidden');
      dimensionsBadge.textContent = `${previewImage.naturalWidth} × ${previewImage.naturalHeight} px`;
      saveToHistory(mapUrlInput.value.trim(), finalUrl, sourceTypeBadge.textContent);
    };

    previewImage.onerror = () => {
      imageLoader.classList.add('hidden');
      dimensionsBadge.textContent = 'Preview unavailable';
      showStatus(
        'Image could not be loaded directly. Try opening the Direct Image Link in a new tab or using a full Google Maps photo URL.',
        'error'
      );
    };

    previewImage.src = finalUrl;
  }

  function saveToHistory(inputUrl, previewUrl, label) {
    if (!inputUrl || !previewUrl) return;
    let items = [];
    try {
      items = JSON.parse(localStorage.getItem(STORAGE_HISTORY) || '[]');
    } catch {
      items = [];
    }

    const thumbUrl = currentSupportsResize ? `${currentBaseImageUrl}=w400` : previewUrl;
    items = items.filter((item) => item.inputUrl !== inputUrl);
    items.unshift({ inputUrl, thumbUrl, label, ts: Date.now() });
    items = items.slice(0, 8);
    localStorage.setItem(STORAGE_HISTORY, JSON.stringify(items));
    renderHistory();
  }

  function renderHistory() {
    let items = [];
    try {
      items = JSON.parse(localStorage.getItem(STORAGE_HISTORY) || '[]');
    } catch {
      items = [];
    }

    if (!items.length) {
      historySection.classList.add('hidden');
      return;
    }

    historySection.classList.remove('hidden');
    historyGrid.innerHTML = '';

    items.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'history-item';
      btn.innerHTML = `
        <img class="history-thumb" src="${item.thumbUrl}" alt="${item.label}" referrerpolicy="no-referrer" loading="lazy" />
        <div class="history-label">${item.label}</div>
      `;
      btn.addEventListener('click', () => {
        mapUrlInput.value = item.inputUrl;
        updateInputButtons();
        handleLookup(item.inputUrl);
      });
      historyGrid.appendChild(btn);
    });
  }

  async function handleLookup(rawUrl) {
    const trimmed = rawUrl.trim();
    if (!trimmed) return;

    hideStatus();
    setLoading(true);

    try {
      let parsed = parseMapsUrlLocally(trimmed);

      if (!parsed) {
        if (!/^https?:\/\/(maps\.app\.goo\.gl|goo\.gl|www\.google\.|maps\.google\.)/i.test(trimmed)) {
          throw new Error('Please enter a valid Google Maps photo URL or maps.app.goo.gl share link.');
        }
        showStatus('Resolving Google Maps share link via proxy...', 'info');
        parsed = await resolveViaProxy(trimmed);
        hideStatus();
      }

      renderPreview(parsed);
    } catch (err) {
      resultSection.classList.add('hidden');
      showStatus(
        `${err.message} Tip: On desktop Google Maps, click a photo first and copy the full URL containing "!1sAF1Qip..." for instant preview.`,
        'error'
      );
    } finally {
      setLoading(false);
    }
  }

  // Event Listeners
  urlForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleLookup(mapUrlInput.value);
  });

  mapUrlInput.addEventListener('input', updateInputButtons);

  pasteBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        mapUrlInput.value = text.trim();
        updateInputButtons();
        handleLookup(text);
      }
    } catch {
      showToast('Clipboard permission denied. Please paste manually.');
    }
  });

  clearBtn.addEventListener('click', () => {
    mapUrlInput.value = '';
    updateInputButtons();
    hideStatus();
    mapUrlInput.focus();
  });

  document.querySelectorAll('.sample-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const key = chip.getAttribute('data-sample');
      const url = SAMPLE_URLS[key];
      if (url) {
        mapUrlInput.value = url;
        updateInputButtons();
        handleLookup(url);
      }
    });
  });

  resolutionGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.res-btn');
    if (!btn) return;
    document.querySelectorAll('.res-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentResolution = btn.getAttribute('data-res');
    loadImageAtCurrentResolution();
  });

  copyUrlBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(directUrlOutput.value);
      showToast('Direct image URL copied!');
    } catch {
      directUrlOutput.select();
      document.execCommand('copy');
      showToast('Direct image URL copied!');
    }
  });

  downloadBtn.addEventListener('click', async () => {
    const imageUrl = directUrlOutput.value;
    if (!imageUrl) return;

    downloadBtn.disabled = true;
    try {
      const res = await fetch(imageUrl, { referrerPolicy: 'no-referrer' });
      if (!res.ok) throw new Error('Direct download blocked');
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `mapsnap-${Date.now()}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
      showToast('Download started!');
    } catch {
      window.open(imageUrl, '_blank', 'noopener,noreferrer');
      showToast('Opened image in new tab — right-click to Save As.');
    } finally {
      downloadBtn.disabled = false;
    }
  });

  clearHistoryBtn.addEventListener('click', () => {
    localStorage.removeItem(STORAGE_HISTORY);
    renderHistory();
    showToast('History cleared');
  });

  // Modals
  howItWorksBtn.addEventListener('click', () => howModal.classList.remove('hidden'));
  settingsBtn.addEventListener('click', () => {
    customProxyInput.value = localStorage.getItem(STORAGE_PROXY) || '';
    settingsModal.classList.remove('hidden');
  });

  document.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', () => {
      howModal.classList.add('hidden');
      settingsModal.classList.add('hidden');
      lightboxModal.classList.add('hidden');
    });
  });

  function openLightbox() {
    if (!previewImage.src) return;
    lightboxImage.src = previewImage.src;
    lightboxModal.classList.remove('hidden');
  }

  previewImage.addEventListener('click', openLightbox);
  zoomHintBtn.addEventListener('click', openLightbox);

  // Scroll-reveal animation for sections
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealEls.forEach((el) => observer.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  }

  saveProxyBtn.addEventListener('click', () => {
    const val = customProxyInput.value.trim();
    if (val) {
      localStorage.setItem(STORAGE_PROXY, val);
      showToast('Custom proxy saved!');
    } else {
      localStorage.removeItem(STORAGE_PROXY);
      showToast('Cleared custom proxy.');
    }
    settingsModal.classList.add('hidden');
  });

  resetProxyBtn.addEventListener('click', () => {
    localStorage.removeItem(STORAGE_PROXY);
    customProxyInput.value = '';
    showToast('Reset to default proxies.');
  });

  // Init
  updateInputButtons();
  renderHistory();
})();
