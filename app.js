(function () {
    'use strict';

    /* ---------------- Constants & state ---------------- */
    var SAMPLES = {
      'photo-id': 'https://www.google.com/maps/place/Taj+Mahal/@27.1751448,78.0421422,3a,75y,90t/data=!3m8!1e2!3m6!1sAF1QipN4_0V5vQ9y9Z3V5s6z9z8z7z6z5z4z3z2z1z0!2e10!3e12!6shttps:%2F%2Flh5.googleusercontent.com%2Fp%2FAF1QipM4gn5qR89yKQiYbf2v8V2Mt-u27-8xlwgzbG3J%3Dw203-h152-k-no!7i4032!8i3024',
      'usercontent': 'https://lh5.googleusercontent.com/p/AF1QipM4gn5qR89yKQiYbf2v8V2Mt-u27-8xlwgzbG3J=w203-h152-k-no',
      'streetview': 'https://www.google.com/maps/@45.4360629,12.3305426,3a,60y,236.1h,86.64t/data=!3m7!1e1!3m5!1sjGaYvr31o-KsarHZtXbc5w!2e0!7i13312!8i6656'
    };
    var RESOLUTIONS = {
      s0:    { label: 'Original', sv: [4096, 2304] },
      w3840: { label: '4K',       sv: [3840, 2160] },
      w1920: { label: 'Full HD',  sv: [1920, 1080] },
      w1200: { label: 'HD',       sv: [1200, 675] },
      w600:  { label: 'Medium',   sv: [600, 338] }
    };
    var PUBLIC_PROXIES = [
      'https://api.allorigins.win/raw?url=',
      'https://api.codetabs.com/v1/proxy?quest=',
      'https://corsproxy.io/?url='
    ];
    var HISTORY_KEY = 'mapsnap-history';
    var PROXY_KEY = 'mapsnap-proxy';
    var THEME_KEY = 'mapsnap-theme';
    var HISTORY_CAP = 12;

    var state = {
      type: null,        // 'photo' | 'streetview' | 'direct' | 'fixed'
      label: '',
      baseUrl: '',       // googleusercontent base (no =size) or fixed image URL
      panoid: '',
      yaw: 0,
      res: 'w1920',
      sourceUrl: '',
      directUrl: '',
      loaded: false
    };
    var busy = false;
    var toastTimer = null;
    var lastFocused = null;

    /* ---------------- DOM ---------------- */
    function $(id) { return document.getElementById(id); }
    var form = $('urlForm'), input = $('mapUrlInput'), pasteBtn = $('pasteBtn'),
        clearBtn = $('clearBtn'), submitBtn = $('submitBtn'),
        statusBanner = $('statusBanner'), resultSection = $('resultSection'),
        sourceBadge = $('sourceTypeBadge'), dimBadge = $('dimensionsBadge'),
        resGroup = $('resolutionGroup'), loader = $('imageLoader'),
        previewImg = $('previewImage'), stageError = $('stageError'),
        zoomBtn = $('zoomHintBtn'), directOut = $('directUrlOutput'),
        copyBtn = $('copyUrlBtn'), downloadBtn = $('downloadBtn'),
        openTabBtn = $('openTabBtn'), retryBtn = $('retryBtn'),
        historySection = $('historySection'), historyGrid = $('historyGrid'),
        toastEl = $('toast');

    /* ---------------- Storage helpers ---------------- */
    function storeGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
    function storeSet(key, val) { try { localStorage.setItem(key, val); } catch (e) { /* private mode */ } }
    function storeRemove(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } }

    /* ---------------- Toast & status ---------------- */
    function toast(msg) {
      toastEl.textContent = msg;
      toastEl.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toastEl.classList.add('hidden'); }, 3400);
    }
    var STATUS_ICONS = {
      info: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
      error: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
      success: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="8.5 12.5 11 15 15.5 9.5"/></svg>'
    };
    function showStatus(type, html) {
      statusBanner.className = 'status-banner ' + type;
      statusBanner.innerHTML = STATUS_ICONS[type] +
        '<div class="status-text">' + html + '</div>' +
        '<button type="button" class="status-close" aria-label="Dismiss message">&times;</button>';
      statusBanner.querySelector('.status-close').addEventListener('click', hideStatus);
    }
    function hideStatus() { statusBanner.classList.add('hidden'); statusBanner.innerHTML = ''; }

    function setBusy(on, label) {
      busy = on;
      submitBtn.disabled = on;
      submitBtn.querySelector('.btn-label').textContent = on ? (label || 'Working…') : 'Preview Photo';
      submitBtn.querySelector('.spinner').classList.toggle('hidden', !on);
    }

    /* ---------------- URL parsing ---------------- */
    function safeDecode(s) {
      try { return decodeURIComponent(s); } catch (e) { return s; }
    }
    function stripSizeParams(urlStr) {
      /* https://lh5.googleusercontent.com/p/AF1Qip…=w203-h152-k-no -> base without =… */
      try {
        var u = new URL(urlStr);
        var path = u.pathname.split('=')[0];
        return u.origin + path;
      } catch (e) {
        return urlStr.split('=')[0].split('?')[0];
      }
    }
    function isGoogleCdn(host) {
      return /(^|\.)googleusercontent\.com$/i.test(host) || /(^|\.)ggpht\.com$/i.test(host);
    }
    function photoFromId(id, label) {
      return { type: 'photo', label: label || 'Google Maps Photo', baseUrl: 'https://lh5.googleusercontent.com/p/' + id };
    }
    function streetViewFrom(panoid, yaw) {
      return { type: 'streetview', label: 'Street View', panoid: panoid, yaw: yaw || 0 };
    }
    function parseYaw(urlStr) {
      var m = urlStr.match(/@[^/]*?([\d.]+)h(?:,|\/)/) || urlStr.match(/[?&](?:heading|yaw)=([\d.]+)/);
      return m ? parseFloat(m[1]) : 0;
    }

    /* Returns a result object, {needsProxy:true}, or null. */
    function parseLink(raw) {
      var text = raw.trim();
      if (!text) return null;
      if (!/^https?:\/\//i.test(text)) {
        if (/^(www\.|maps\.|goo\.gl|g\.co|google\.|lh\d\.)/i.test(text)) text = 'https://' + text;
        else return null;
      }
      var url;
      try { url = new URL(text); } catch (e) { return null; }
      var host = url.hostname.toLowerCase();
      var decoded = safeDecode(text);

      /* 1. Direct googleusercontent / ggpht image URL */
      if (isGoogleCdn(host)) {
        if (/streetviewpixels/i.test(host) || /\/cbk/i.test(url.pathname)) {
          var panoDirect = url.searchParams.get('panoid');
          if (panoDirect) return streetViewFrom(panoDirect, parseFloat(url.searchParams.get('yaw')) || 0);
        }
        return { type: 'direct', label: 'Direct Image Link', baseUrl: stripSizeParams(text) };
      }

      /* 2. Embedded encoded image URL inside !6s… (takes priority over !1s) */
      var embedded = decoded.match(/!6s(https?:\/\/[^\s!]+)/i);
      if (embedded) {
        var emb = embedded[1].replace(/&amp;/g, '&');
        try {
          var embHost = new URL(emb).hostname.toLowerCase();
          if (isGoogleCdn(embHost)) return { type: 'photo', label: 'Google Maps Photo', baseUrl: stripSizeParams(emb) };
        } catch (e) { /* fall through */ }
      }
      var embeddedAny = decoded.match(/https?:\/\/(?:lh\d+|geo\d+)\.(?:googleusercontent|ggpht)\.com\/[^\s"'<>!]+/i);
      if (embeddedAny && !/google\.com\/maps/i.test(embeddedAny[0])) {
        return { type: 'photo', label: 'Google Maps Photo', baseUrl: stripSizeParams(embeddedAny[0]) };
      }

      /* 3. Explicit Street View panoid parameter */
      var panoidParam = url.searchParams.get('panoid');
      if (panoidParam) return streetViewFrom(panoidParam, parseYaw(text));

      /* 4. Google Maps photo ID: !1sAF1Qip… */
      var photoId = decoded.match(/!1s(AF1Qip[\w-]+)/) || decoded.match(/\b(AF1Qip[\w-]{12,})/);
      if (photoId) return photoFromId(photoId[1]);

      /* 5. Street View panorama: !1s<panoid>!2e0 */
      var sv = decoded.match(/!1s([\w-]{10,})!2e0(?:!|$)/);
      if (sv) return streetViewFrom(sv[1], parseYaw(text));

      /* 6. Short share links & place links -> resolve via proxy */
      if (host === 'maps.app.goo.gl' || host === 'goo.gl' || host === 'g.co' ||
          host === 'maps.google.com' || /(^|\.)google\.[a-z.]+$/i.test(host)) {
        return { needsProxy: true, url: text };
      }

      /* 7. Any other direct image URL */
      if (/\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(url.pathname)) {
        return { type: 'fixed', label: 'Direct Image Link', baseUrl: text };
      }
      return null;
    }

    function extractFromHtml(html, sourceUrl) {
      var clean = html.replace(/\\u0026/g, '&').replace(/\\\//g, '/').replace(/&amp;/g, '&');
      var og = clean.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
               clean.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
               clean.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i) ||
               clean.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i);
      if (og) {
        var img = safeDecode(og[1]);
        var pano = img.match(/[?&]panoid=([\w-]+)/);
        if (/streetviewpixels/i.test(img) && pano) return streetViewFrom(pano[1], 0);
        try {
          if (isGoogleCdn(new URL(img).hostname.toLowerCase())) {
            return { type: 'photo', label: 'Shared Link Photo', baseUrl: stripSizeParams(img) };
          }
        } catch (e) { /* keep looking */ }
        if (/^https?:\/\//i.test(img)) return { type: 'fixed', label: 'Shared Link Photo', baseUrl: img };
      }
      var af = clean.match(/\b(AF1Qip[\w-]{12,})/);
      if (af) return photoFromId(af[1], 'Shared Link Photo');
      var cdn = clean.match(/https?:\/\/(?:lh\d+|geo\d+)\.(?:googleusercontent|ggpht)\.com\/[^\s"'<>\\]+/i);
      if (cdn) return { type: 'photo', label: 'Shared Link Photo', baseUrl: stripSizeParams(cdn[0]) };
      return null;
    }

    function proxyUrl(proxy, target) {
      if (proxy.indexOf('{url}') !== -1) return proxy.replace('{url}', encodeURIComponent(target));
      if (/[=?]$/.test(proxy) || proxy.indexOf('?') !== -1) return proxy + encodeURIComponent(target);
      return proxy + '?url=' + encodeURIComponent(target);
    }
    function fetchWithTimeout(url, ms) {
      var controller = ('AbortController' in window) ? new AbortController() : null;
      var timer = controller ? setTimeout(function () { controller.abort(); }, ms) : null;
      return fetch(url, controller ? { signal: controller.signal } : {})
        .then(function (res) { if (timer) clearTimeout(timer); return res; })
        .catch(function (err) { if (timer) clearTimeout(timer); throw err; });
    }
    function resolveViaProxy(target) {
      var custom = (storeGet(PROXY_KEY) || '').trim();
      var proxies = custom ? [custom].concat(PUBLIC_PROXIES) : PUBLIC_PROXIES.slice();
      var attempt = 0;
      function next() {
        if (attempt >= proxies.length) return Promise.reject(new Error('all-proxies-failed'));
        var proxy = proxies[attempt++];
        showStatus('info', 'Resolving your share link… <strong>trying proxy ' + attempt + ' of ' + proxies.length + '</strong>. This can take a few seconds.');
        return fetchWithTimeout(proxyUrl(proxy, target), 14000)
          .then(function (res) {
            if (!res.ok) throw new Error('proxy-' + res.status);
            return res.text();
          })
          .then(function (html) {
            var found = extractFromHtml(html, target);
            if (!found) throw new Error('no-image-in-page');
            return found;
          })
          .catch(function () { return next(); });
      }
      return next();
    }

    /* ---------------- Image URL building ---------------- */
    function buildUrl(resKey) {
      if (state.type === 'streetview') {
        var dims = RESOLUTIONS[resKey].sv;
        return 'https://streetviewpixels-pa.googleapis.com/v1/thumbnail?panoid=' +
          encodeURIComponent(state.panoid) +
          '&cb_client=maps_sv.tactile&w=' + dims[0] + '&h=' + dims[1] +
          '&yaw=' + (state.yaw || 0) + '&pitch=0&thumbfov=100';
      }
      if (state.type === 'fixed') return state.baseUrl;
      return state.baseUrl + '=' + resKey;
    }
    function thumbUrl() {
      if (state.type === 'streetview') return buildUrl('w600');
      if (state.type === 'fixed') return state.baseUrl;
      return state.baseUrl + '=w600';
    }

    /* ---------------- Result rendering ---------------- */
    function syncResolutionButtons() {
      var fixed = state.type === 'fixed';
      resGroup.querySelectorAll('.res-btn').forEach(function (btn) {
        var active = btn.getAttribute('data-res') === state.res;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.disabled = fixed;
        btn.title = fixed ? 'This image has a single fixed size' : RESOLUTIONS[btn.getAttribute('data-res')].label + ' resolution';
      });
    }
    function loadPreview() {
      state.directUrl = buildUrl(state.res);
      state.loaded = false;
      directOut.value = state.directUrl;
      openTabBtn.href = state.directUrl;
      dimBadge.textContent = 'Loading size…';
      loader.classList.remove('hidden');
      stageError.classList.add('hidden');
      previewImg.classList.add('hidden');
      zoomBtn.classList.add('hidden');
      previewImg.removeAttribute('src');
      previewImg.src = state.directUrl;
    }
    function showResult(parsed, sourceUrl, scroll) {
      state.type = parsed.type;
      state.label = parsed.label;
      state.baseUrl = parsed.baseUrl || '';
      state.panoid = parsed.panoid || '';
      state.yaw = parsed.yaw || 0;
      state.sourceUrl = sourceUrl;
      sourceBadge.textContent = parsed.label;
      syncResolutionButtons();
      resultSection.classList.remove('hidden');
      loadPreview();
      if (scroll !== false) {
        setTimeout(function () { resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
      }
    }
    previewImg.addEventListener('load', function () {
      if (!previewImg.getAttribute('src')) return;
      state.loaded = true;
      loader.classList.add('hidden');
      stageError.classList.add('hidden');
      previewImg.classList.remove('hidden');
      zoomBtn.classList.remove('hidden');
      dimBadge.textContent = previewImg.naturalWidth.toLocaleString() + ' × ' + previewImg.naturalHeight.toLocaleString() + ' px';
      showStatus('success', '<strong>Preview ready.</strong> ' + RESOLUTIONS[state.res].label +
        ' · ' + previewImg.naturalWidth.toLocaleString() + ' × ' + previewImg.naturalHeight.toLocaleString() +
        ' px. Switch resolution above, or download the image below.');
      addToHistory();
    });
    previewImg.addEventListener('error', function () {
      if (!previewImg.getAttribute('src')) return;
      loader.classList.add('hidden');
      previewImg.classList.add('hidden');
      zoomBtn.classList.add('hidden');
      stageError.classList.remove('hidden');
      dimBadge.textContent = 'Failed to load';
      showStatus('error', '<strong>That image could not be loaded.</strong> It may have been removed from Google Maps, or the link may be incomplete. Try copying the link again while the photo is open full screen.');
    });
    retryBtn.addEventListener('click', function () {
      hideStatus();
      loadPreview();
    });
    resGroup.addEventListener('click', function (e) {
      var btn = e.target.closest('.res-btn');
      if (!btn || btn.disabled) return;
      var res = btn.getAttribute('data-res');
      if (res === state.res && state.loaded) return;
      state.res = res;
      syncResolutionButtons();
      hideStatus();
      loadPreview();
    });

    /* ---------------- Submit flow ---------------- */
    function handleSubmit() {
      var raw = input.value.trim();
      if (!raw) {
        showStatus('error', '<strong>Paste a link first.</strong> Copy a Google Maps photo URL, a Street View link, or a <code>maps.app.goo.gl</code> share link, then hit Preview Photo.');
        input.focus();
        return;
      }
      var parsed = parseLink(raw);
      if (!parsed) {
        showStatus('error', '<strong>That link was not recognised.</strong> MapSnap works with Google Maps photo URLs (<code>!1sAF1Qip…</code>), <code>maps.app.goo.gl</code> share links, Street View links, and direct <code>googleusercontent.com</code> image URLs.');
        return;
      }
      hideStatus();
      if (parsed.needsProxy) {
        setBusy(true, 'Resolving link…');
        resolveViaProxy(parsed.url)
          .then(function (found) {
            setBusy(false);
            showResult(found, raw);
          })
          .catch(function () {
            setBusy(false);
            showStatus('error', '<strong>Could not resolve that share link.</strong> The public proxies may be busy right now. Try again in a moment, add your own proxy under <strong>Proxy Settings</strong> (top right), or copy the photo URL from desktop Google Maps, those load instantly.');
            toast('Share link could not be resolved');
          });
        return;
      }
      showResult(parsed, raw);
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!busy) handleSubmit();
    });

    /* ---------------- Input helpers ---------------- */
    function syncClearBtn() { clearBtn.classList.toggle('hidden', !input.value); }
    input.addEventListener('input', syncClearBtn);
    clearBtn.addEventListener('click', function () {
      input.value = '';
      syncClearBtn();
      hideStatus();
      input.focus();
    });
    pasteBtn.addEventListener('click', function () {
      if (!navigator.clipboard || !navigator.clipboard.readText) {
        toast('Clipboard access is not available here, tap the box and paste manually');
        input.focus();
        return;
      }
      navigator.clipboard.readText().then(function (text) {
        if (text && text.trim()) {
          input.value = text.trim();
          syncClearBtn();
          toast('Link pasted, hit Preview Photo');
          submitBtn.focus();
        } else {
          toast('Your clipboard looks empty, copy a Maps link first');
          input.focus();
        }
      }).catch(function () {
        toast('Paste was blocked by the browser, tap the box and paste manually');
        input.focus();
      });
    });
    document.querySelectorAll('.sample-chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var sample = SAMPLES[chip.getAttribute('data-sample')];
        if (!sample || busy) return;
        input.value = sample;
        syncClearBtn();
        handleSubmit();
      });
    });

    /* ---------------- Copy / download / zoom ---------------- */
    function copyText(text, doneMsg) {
      function fallback() {
        directOut.focus();
        directOut.select();
        try {
          document.execCommand('copy');
          toast(doneMsg);
        } catch (e) {
          toast('Copy failed, select the link and copy it manually');
        }
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast(doneMsg); }).catch(fallback);
      } else fallback();
    }
    copyBtn.addEventListener('click', function () {
      if (!state.directUrl) return;
      copyText(state.directUrl, 'Direct image link copied');
      var label = copyBtn.querySelector('span');
      var original = label.textContent;
      label.textContent = 'Copied ✓';
      setTimeout(function () { label.textContent = original; }, 1800);
    });
    downloadBtn.addEventListener('click', function () {
      if (!state.directUrl) return;
      var label = downloadBtn.querySelector('.dl-label');
      var original = label.textContent;
      downloadBtn.disabled = true;
      label.textContent = 'Downloading…';
      fetch(state.directUrl)
        .then(function (res) {
          if (!res.ok) throw new Error('download-' + res.status);
          return res.blob();
        })
        .then(function (blob) {
          var ext = 'jpg';
          if (/png/.test(blob.type)) ext = 'png';
          else if (/webp/.test(blob.type)) ext = 'webp';
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'mapsnap-' + Date.now() + '.' + ext;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
          toast('Image downloaded at ' + RESOLUTIONS[state.res].label + ' resolution');
        })
        .catch(function () {
          window.open(state.directUrl, '_blank', 'noopener');
          toast('Direct download was blocked, opened the image in a new tab instead');
        })
        .then(function () {
          downloadBtn.disabled = false;
          label.textContent = original;
        });
    });
    function openLightbox() {
      if (!state.directUrl || !state.loaded) return;
      $('lightboxImage').src = state.directUrl;
      openModal($('lightboxModal'));
    }
    previewImg.addEventListener('click', openLightbox);
    zoomBtn.addEventListener('click', openLightbox);

    /* ---------------- History ---------------- */
    function readHistory() {
      try {
        var items = JSON.parse(storeGet(HISTORY_KEY) || '[]');
        return Array.isArray(items) ? items : [];
      } catch (e) { return []; }
    }
    function historyKeyOf(item) {
      return item.type === 'streetview' ? 'sv:' + item.panoid + ':' + item.yaw : item.type + ':' + item.baseUrl;
    }
    function addToHistory() {
      if (!state.type) return;
      var item = {
        type: state.type, label: state.label, baseUrl: state.baseUrl,
        panoid: state.panoid, yaw: state.yaw, sourceUrl: state.sourceUrl,
        thumb: thumbUrl(), ts: Date.now()
      };
      var items = readHistory().filter(function (it) { return historyKeyOf(it) !== historyKeyOf(item); });
      items.unshift(item);
      items = items.slice(0, HISTORY_CAP);
      storeSet(HISTORY_KEY, JSON.stringify(items));
      renderHistory(items);
    }
    function renderHistory(items) {
      items = items || readHistory();
      historySection.classList.toggle('hidden', items.length === 0);
      historyGrid.innerHTML = '';
      items.forEach(function (item) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'history-item';
        btn.setAttribute('aria-label', 'Reload preview: ' + item.label);
        var when = new Date(item.ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) +
          ', ' + new Date(item.ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
        btn.innerHTML = '<img alt="" loading="lazy" referrerpolicy="no-referrer" src="' + item.thumb.replace(/"/g, '&quot;') + '">' +
          '<span class="history-meta"><strong></strong><span>' + when + '</span></span>';
        btn.querySelector('strong').textContent = item.label;
        btn.addEventListener('click', function () {
          if (item.sourceUrl) { input.value = item.sourceUrl; syncClearBtn(); }
          hideStatus();
          showResult(item, item.sourceUrl || '');
          toast('Loaded from recent previews');
        });
        historyGrid.appendChild(btn);
      });
    }
    $('clearHistoryBtn').addEventListener('click', function () {
      storeRemove(HISTORY_KEY);
      renderHistory([]);
      toast('Recent previews cleared');
    });
    renderHistory();

    /* ---------------- Modals ---------------- */
    var openModalEl = null;
    function openModal(modal) {
      lastFocused = document.activeElement;
      openModalEl = modal;
      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      var focusTarget = modal.querySelector('input, .modal-close, .lightbox-close, button');
      if (focusTarget) setTimeout(function () { focusTarget.focus(); }, 40);
    }
    function closeModal(modal) {
      modal.classList.add('hidden');
      if (openModalEl === modal) openModalEl = null;
      document.body.style.overflow = '';
      if (lastFocused && lastFocused.focus) lastFocused.focus();
    }
    document.querySelectorAll('.modal').forEach(function (modal) {
      modal.querySelectorAll('[data-close-modal]').forEach(function (el) {
        el.addEventListener('click', function () { closeModal(modal); });
      });
    });
    document.addEventListener('keydown', function (e) {
      if (!openModalEl) return;
      if (e.key === 'Escape') { closeModal(openModalEl); return; }
      if (e.key === 'Tab') {
        var focusables = openModalEl.querySelectorAll('button, input, a[href]');
        if (!focusables.length) return;
        var first = focusables[0], last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    $('howItWorksBtn').addEventListener('click', function () { openModal($('howModal')); });
    $('footerHowBtn').addEventListener('click', function () { openModal($('howModal')); });
    function openSettings() {
      $('customProxyInput').value = storeGet(PROXY_KEY) || '';
      openModal($('settingsModal'));
    }
    $('settingsBtn').addEventListener('click', openSettings);
    $('footerSettingsBtn').addEventListener('click', openSettings);
    $('saveProxyBtn').addEventListener('click', function () {
      var val = $('customProxyInput').value.trim();
      if (val && !/^https?:\/\//i.test(val)) {
        toast('Proxy URL must start with https://');
        return;
      }
      if (val) storeSet(PROXY_KEY, val); else storeRemove(PROXY_KEY);
      closeModal($('settingsModal'));
      toast(val ? 'Custom proxy saved, it will be tried first for share links' : 'Custom proxy removed, using public proxies');
    });
    $('resetProxyBtn').addEventListener('click', function () {
      $('customProxyInput').value = '';
      storeRemove(PROXY_KEY);
      toast('Proxy reset to public defaults');
    });

    /* ---------------- Theme ---------------- */
    function applyTheme(theme, save) {
      document.documentElement.setAttribute('data-theme', theme);
      $('themeColorMeta').setAttribute('content', theme === 'dark' ? '#070d1a' : '#f6f8fc');
      if (save) storeSet(THEME_KEY, theme);
    }
    function toggleTheme() {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next, true);
      toast(next === 'dark' ? 'Dark mode on' : 'Light mode on');
    }
    applyTheme(document.documentElement.getAttribute('data-theme') || 'light', false);
    $('themeBtn').addEventListener('click', toggleTheme);
    $('footerThemeBtn').addEventListener('click', toggleTheme);

    /* ---------------- FAQ accordion ---------------- */
    document.querySelectorAll('.faq-item').forEach(function (item) {
      var q = item.querySelector('.faq-q');
      q.addEventListener('click', function () {
        var willOpen = !item.classList.contains('open');
        document.querySelectorAll('.faq-item.open').forEach(function (other) {
          other.classList.remove('open');
          other.querySelector('.faq-q').setAttribute('aria-expanded', 'false');
        });
        if (willOpen) {
          item.classList.add('open');
          q.setAttribute('aria-expanded', 'true');
        }
      });
    });

    /* ---------------- Header shadow & reveal ---------------- */
    var header = $('siteHeader');
    function onScroll() { header.classList.toggle('scrolled', window.scrollY > 8); }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if ('IntersectionObserver' in window && !reduced) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0, rootMargin: '0px 0px 90px 0px' });
      document.querySelectorAll('.reveal').forEach(function (el) { io.observe(el); });
    } else {
      document.querySelectorAll('.reveal').forEach(function (el) { el.classList.add('in'); });
    }

    $('yearNow').textContent = new Date().getFullYear();
    syncClearBtn();
  })();
