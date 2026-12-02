(() => {
  const dialogLayer = document.getElementById('dialog-layer');
  const dialogTitle = document.getElementById('dialog-title');
  const dialogContent = document.getElementById('dialog-content');
  const dialogFooter = document.getElementById('dialog-footer');
  const toast = document.getElementById('toast');
  const micIndicator = document.getElementById('mic-indicator');
  const micMessage = document.getElementById('mic-message');
  const orbSystem = document.getElementById('orb-system');
  let toastTimer;
  let recognition = null;
  let voiceEnabled = false;
  let isRecognizing = false;
  let awaitingCommand = false;
  let activeVoiceLanguage = 'ar-SA';
  let commandTimeout = null;
  let restartTimeout = null;
  let speechOutputActive = false;
  let localSpeechReadyLanguage = null;
  let screenStream = null;
  let screenVideo = null;
  let screenPreviewTimer = null;
  let screenModelTimer = null;
  let visionModelReady = false;
  let isDescribingScreen = false;
  let clapStream = null;
  let clapContext = null;
  let clapAnalyser = null;
  let clapFrame = 0;
  let lastClapAt = 0;
  const localTasks = loadLocalCollection('tasks');
  const localEvents = loadLocalCollection('events');
  const localWorkflows = loadLocalCollection('workflows');
  const recentActions = [];
  const upgradeStorageKey = 'jarvis-self-development-requests-v1';
  const upgradeRequests = loadUpgradeRequests();
  const localChatHistory = [];

  function toggleFullscreen() {
    const root = document.documentElement;
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else root.requestFullscreen();
    } catch { sayToast('المتصفح منع ملء الشاشة هنا.'); }
  }

  const sectionTitles = {
    'Command Center': 'مركز القيادة', Agents: 'الوكلاء', Memory: 'الذاكرة',
    'Knowledge Base': 'قاعدة المعرفة', 'Research Agent': 'وكيل البحث', 'Quick access': 'الوصول السريع'
  };
  const infoTitles = { Location: 'الموقع', Weather: 'الطقس', Network: 'الشبكة' };

  // ربط كل عناصر الواجهة التي لها data-action بنفس معالج الأوامر
  function bindActions() {
    for (const element of document.querySelectorAll('[data-action]')) {
      const label = element.getAttribute('aria-label') || element.textContent.trim().replace(/\s+/g, ' ').slice(0, 40);
      element.addEventListener('click', () => handleAction(element.dataset.action, label));
    }
  }

  function refreshCounts() {
    const set = (id, text) => { const node = document.getElementById(id); if (node) node.textContent = text; };
    set('badge-tasks', String(localTasks.length));
    set('feed-tasks', `${localTasks.length} مهمة`);
    set('feed-upgrades', `${upgradeRequests.length} طلب`);
    set('tl-events', String(localEvents.length));
    set('mem-tasks', String(localTasks.length));
    set('mem-events', String(localEvents.length));
    set('mem-flows', String(localWorkflows.length));
    set('mem-line', `${localTasks.length + localEvents.length + localWorkflows.length} عنصر محفوظ محليًا`);
  }

  function updateClock() {
    const now = new Date();
    document.getElementById('live-date').textContent = new Intl.DateTimeFormat('ar-KW', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kuwait'
    }).format(now);
    document.getElementById('live-time').textContent = new Intl.DateTimeFormat('ar-KW', {
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true, timeZone: 'Asia/Kuwait'
    }).format(now);
  }

  function sayToast(message) {
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3200);
  }

  function openExternal(url) {
    const opened = window.open(url, '_blank');
    if (opened) opened.opener = null;
    return Boolean(opened);
  }

  function showDialog(title, body, actions = []) {
    dialogTitle.textContent = title;
    dialogContent.replaceChildren();
    if (typeof body === 'string') {
      dialogContent.innerHTML = body;
    } else if (body instanceof Node) {
      dialogContent.append(body);
    }
    dialogFooter.replaceChildren();
    for (const action of actions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = action.kind === 'primary' ? 'primary-button' : action.kind === 'danger' ? 'danger-button' : 'secondary-button';
      button.textContent = action.label;
      button.addEventListener('click', action.onClick);
      dialogFooter.append(button);
    }
    dialogLayer.hidden = false;
    document.getElementById('dialog-close').focus();
  }

  function closeDialog() {
    if (screenStream) stopScreenShare();
    clearInterval(screenModelTimer);
    screenModelTimer = null;
    dialogLayer.hidden = true;
    dialogContent.replaceChildren();
    dialogFooter.replaceChildren();
    refreshCounts();
  }

  function logAction(label) {
    const time = new Intl.DateTimeFormat('ar-KW', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Kuwait' }).format(new Date());
    recentActions.unshift({ label, time });
    recentActions.length = Math.min(recentActions.length, 20);
  }

  function card(title, status, detail) {
    return `<div class="status-card"><strong>${escapeHtml(title)}</strong><div class="status-label">${escapeHtml(status)}</div><p class="muted">${escapeHtml(detail)}</p></div>`;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }

  function loadUpgradeRequests() {
    try {
      const saved = JSON.parse(localStorage.getItem(upgradeStorageKey) || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  function loadLocalCollection(name) {
    try {
      const saved = JSON.parse(localStorage.getItem(`jarvis-${name}-v1`) || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  function saveLocalCollection(name, collection) {
    try {
      localStorage.setItem(`jarvis-${name}-v1`, JSON.stringify(collection));
      return true;
    } catch {
      sayToast('تعذّر الحفظ في المتصفح؛ شغّل الموقع عبر Start Jarvis.cmd للحفظ المحلي.');
      return false;
    }
  }

  function saveUpgradeRequests() {
    try {
      localStorage.setItem(upgradeStorageKey, JSON.stringify(upgradeRequests));
      return true;
    } catch {
      return false;
    }
  }

  function openSelfDevelopment() {
    logAction('فتح طلب تطوير جارفس');
    const savedRequests = upgradeRequests.length
      ? `<p class="muted">طلبات محفوظة على هذا الجهاز:</p><ul class="list">${upgradeRequests.slice(0, 5).map(request => `<li><strong>${escapeHtml(request.title)}</strong><br><span class="muted">${escapeHtml(request.status)} · ${escapeHtml(request.createdAt)}</span></li>`).join('')}</ul>`
      : '<p class="muted">لا توجد طلبات تطوير محفوظة بعد.</p>';
    showDialog('تطوير جارفس لنفسه', `<p>اكتب الميزة التي تريدها بعبارة بسيطة. سيحفظ جارفس الطلب محليًا ويعرض طريقة مراجعته.</p><form id="upgrade-form"><label class="field-label" for="upgrade-title">اسم الميزة</label><input class="text-field" id="upgrade-title" required maxlength="120" placeholder="مثال: فتح شات جي بي تي وتجهيز نص للكتابة"><label class="field-label" for="upgrade-details">كيف تريدها أن تعمل؟</label><textarea class="text-area" id="upgrade-details" maxlength="2000" required placeholder="صف ما تقوله لـ جارفس وما تتوقع أن يحدث"></textarea><div class="button-row"><button class="primary-button" type="submit">حفظ طلب التطوير</button></div></form><div class="consent-box">الحفظ يضيف طلبًا محليًا فقط؛ لا يغيّر ملفات جارفس ولا يرسل النص لأي خدمة. قبل أي تطوير فعلي سيعرض التعديل عليك ويطلب موافقتك.</div>${savedRequests}`);
    document.getElementById('upgrade-form').addEventListener('submit', event => {
      event.preventDefault();
      const title = document.getElementById('upgrade-title').value.trim();
      const details = document.getElementById('upgrade-details').value.trim();
      if (!title || !details) return;
      const request = {
        id: (window.crypto?.randomUUID?.()) || String(Date.now()),
        title,
        details,
        createdAt: new Intl.DateTimeFormat('ar-KW', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Kuwait' }).format(new Date()),
        status: 'بانتظار ربط محرك البرمجة ومراجعتك'
      };
      upgradeRequests.unshift(request);
      const saved = saveUpgradeRequests();
      logAction(`حفظ طلب تطوير: ${title}`);
      const saveMessage = saved ? 'حُفظ الطلب في هذا المتصفح على جهازك.' : 'تعذّر الحفظ الدائم؛ بقي الطلب في الذاكرة حتى إغلاق الصفحة.';
      showDialog('طلب التطوير جاهز للمراجعة', `<p><strong>${escapeHtml(title)}</strong></p><p>${escapeHtml(details)}</p><ol class="list"><li>تحويل طلبك إلى خطوات واضحة.</li><li>إعداد تعديل مقترح على نسخة جارفس.</li><li>عرض ما سيتغير عليك قبل تطبيقه.</li><li>انتظار موافقتك الصريحة قبل تعديل الملفات أو تشغيل أي شيء.</li></ol><div class="consent-box">${escapeHtml(saveMessage)} لا يوجد محرك برمجة متصل الآن، لذلك لم يتغير كود جارفس.</div>`, [
        { label: 'رجوع إلى الطلبات', kind: 'primary', onClick: openSelfDevelopment },
        { label: 'إغلاق', onClick: closeDialog }
      ]);
    });
  }

  function sectionDialog(rawName) {
    const name = sectionTitles[rawName] || rawName;
    logAction(`فتح قسم ${name}`);
    if ((rawName === 'Memory' || rawName === 'Knowledge Base') && window.JarvisCore) { window.JarvisCore.openMemory(); return; }
    if ((rawName === 'Agents' || rawName === 'Research Agent') && window.JarvisCore) { window.JarvisCore.openCapabilities(); return; }
    if (rawName === 'Quick access') {
      openQuickAccessDialog();
      return;
    }
    if (rawName === 'Command Center') {
      showDialog('مركز القيادة', `${card('الواجهة', 'تعمل محليًا', 'لوحة تحكم عربية تفاعلية تعمل على جهازك.')} ${card('الأنظمة', 'قيد الربط', 'التعرّف الصوتي المحلي متاح عند دعم المتصفح؛ الشاشة والكاميرا والواتساب لم تُربط بعد.')}<p class="consent-box">لا تُعرض أرقام تجريبية على أنها قياسات حقيقية. كل حالة تظهر كما هي فعلًا، وستتحدّث عند ربط كل نظام.</p>`);
      return;
    }
    showDialog(name, `${card(name, 'غير مرتبط بعد', 'هذا القسم جاهز كواجهة تفاعلية. سنضيف وظيفته الفعلية على مراحل، مع إظهار حالة الاتصال بوضوح.')}<p class="muted">لن تُعرض بيانات تجريبية على أنها بيانات جهازك.</p>`);
  }

  function openQuickAccessDialog() {
    showDialog('الوصول السريع', `<p>اختر وظيفة مباشرة من هنا. بدء مشاركة الشاشة لا يحدث إلا بعد ضغط زرها واختيار النافذة من نافذة المتصفح.</p><div class="button-row quick-access-actions"><button class="primary-button" id="quick-screen" type="button">مشاركة الشاشة ومعاينتها محليًا</button><button class="secondary-button" id="quick-voice" type="button">إعداد الصوت والميكروفون</button><button class="secondary-button" id="quick-browser" type="button">فتح موقع وتجهيز نص</button><button class="secondary-button" id="quick-task" type="button">إضافة مهمة</button></div>`);
    document.getElementById('quick-screen').addEventListener('click', openScreenVision);
    document.getElementById('quick-voice').addEventListener('click', voiceDialog);
    document.getElementById('quick-browser').addEventListener('click', openBrowser);
    document.getElementById('quick-task').addEventListener('click', openTaskDialog);
  }

  function openScreenVision() {
    const isSharing = Boolean(screenStream);
    showDialog('رؤية الشاشة محليًا', `<p>اختر شاشة أو نافذة بنفسك. لا تُلتقط صورة إلا بعد موافقتك في نافذة المشاركة، ولا يرسل جارفس اللقطة إلا إلى محرك الذكاء المحلي على جهازك.</p>
      <label class="field-label" for="screen-language">لغة الوصف</label><select class="text-field" id="screen-language"><option value="ar-SA">العربية</option></select>
      <div class="consent-box" id="screen-status" aria-live="polite">جارٍ فحص محرك الرؤية المحلي...</div>
      <canvas class="screen-preview" id="screen-preview" aria-label="معاينة محلية للشاشة" hidden></canvas>
      <div class="screen-description" id="screen-description" role="status" aria-live="polite" hidden></div>
      <div class="button-row"><button class="primary-button" id="screen-share" type="button">اختيار شاشة أو نافذة</button><button class="secondary-button" id="screen-capture" type="button" disabled>التقاط لقطة الآن</button><button class="secondary-button" id="screen-describe" type="button" disabled>وصف اللقطة محليًا</button><button class="danger-button" id="screen-stop" type="button" disabled>إيقاف مشاركة الشاشة</button></div>
      <p class="muted">تختار نافذة واحدة أو الشاشة كاملة. النموذج يعمل على هذا الكمبيوتر؛ لا تُحفظ اللقطة كملف، وتتوقف المشاركة عند إغلاق هذه النافذة.</p>`, [
      { label: 'إغلاق', onClick: closeDialog }
    ]);
    const shareButton = document.getElementById('screen-share');
    const captureButton = document.getElementById('screen-capture');
    const describeButton = document.getElementById('screen-describe');
    const stopButton = document.getElementById('screen-stop');
    if (isSharing) {
      captureButton.disabled = false;
      stopButton.disabled = false;
      shareButton.textContent = 'مشاركة الشاشة مستمرة';
    }
    shareButton.addEventListener('click', startScreenShare);
    captureButton.addEventListener('click', captureScreenFrame);
    describeButton.addEventListener('click', describeScreen);
    stopButton.addEventListener('click', () => stopScreenShare());
    refreshVisionModelStatus();
    clearInterval(screenModelTimer);
    screenModelTimer = setInterval(() => {
      if (!dialogLayer.hidden && document.getElementById('screen-status')) refreshVisionModelStatus();
    }, 4500);
  }

  async function refreshVisionModelStatus() {
    const status = document.getElementById('screen-status');
    const describeButton = document.getElementById('screen-describe');
    const canvas = document.getElementById('screen-preview');
    if (!status || !describeButton) return;
    if (location.protocol === 'file:') {
      visionModelReady = false;
      describeButton.disabled = true;
      status.textContent = 'افتح جارفس من زر التشغيل المحلي لتفعيل الاتصال الآمن بمحرك الرؤية المحلي.';
      return;
    }
    try {
      const response = await fetch('/api/status', { cache: 'no-store' });
      if (!response.ok) throw new Error('تعذّر سؤال محرك الرؤية المحلي.');
      const state = await response.json();
      visionModelReady = Boolean(state.runtimeFound && state.serverAvailable && state.modelReady);
      describeButton.disabled = isDescribingScreen || !visionModelReady || !canvas?.width;
      if (!state.runtimeFound) status.textContent = 'محرك Ollama غير موجود داخل مجلد جارفس.';
      else if (!state.serverAvailable) status.textContent = 'يجري تشغيل محرك الرؤية المحلي...';
      else if (!state.modelReady) status.textContent = 'لم يكتمل تنزيل نموذج الرؤية المحلي بعد.';
      else status.textContent = 'محرك Qwen3-VL المحلي جاهز. لن تغادر لقطة الشاشة هذا الكمبيوتر.';
    } catch {
      visionModelReady = false;
      describeButton.disabled = true;
      status.textContent = 'تعذّر الوصول للمحرك المحلي. شغّل جارفس من زر Start Jarvis ثم أعد الفحص.';
    }
  }

  async function startScreenShare() {
    const status = document.getElementById('screen-status');
    if (!navigator.mediaDevices?.getDisplayMedia) {
      if (status) status.textContent = 'هذا المتصفح لا يدعم مشاركة الشاشة من صفحة الويب. لم نبدأ الالتقاط.';
      return;
    }
    try {
      screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      screenVideo = document.createElement('video');
      screenVideo.srcObject = screenStream;
      screenVideo.muted = true;
      screenVideo.playsInline = true;
      await screenVideo.play();
      const track = screenStream.getVideoTracks()[0];
      if (track) track.addEventListener('ended', () => stopScreenShare());
      const shareButton = document.getElementById('screen-share');
      const captureButton = document.getElementById('screen-capture');
      const describeButton = document.getElementById('screen-describe');
      const stopButton = document.getElementById('screen-stop');
      if (shareButton) { shareButton.disabled = true; shareButton.textContent = 'المشاركة نشطة'; }
      if (captureButton) captureButton.disabled = false;
      if (describeButton) describeButton.disabled = isDescribingScreen || !visionModelReady || !document.getElementById('screen-preview')?.width;
      if (stopButton) stopButton.disabled = false;
      if (status) status.textContent = 'المشاركة نشطة. تُحدّث المعاينة محليًا؛ لا يوجد نموذج يصف الصورة بعد.';
      captureScreenFrame();
      clearInterval(screenPreviewTimer);
      screenPreviewTimer = setInterval(captureScreenFrame, 1500);
      logAction('بدء معاينة الشاشة محليًا');
    } catch (error) {
      const failedStream = screenStream;
      screenStream = null;
      screenVideo = null;
      if (failedStream) for (const track of failedStream.getTracks()) track.stop();
      if (status) status.textContent = error?.name === 'NotAllowedError'
        ? 'أُلغيت مشاركة الشاشة أو لم تسمح بها. لم تُلتقط صورة.'
        : `تعذّر بدء المعاينة: ${error?.message || 'المتصفح لم يبدأ مشاركة الشاشة.'}`;
    }
  }

  function captureScreenFrame() {
    const canvas = document.getElementById('screen-preview');
    if (!canvas || !screenVideo || screenVideo.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !screenVideo.videoWidth || !screenVideo.videoHeight) return;
    const maxWidth = 960;
    const maxHeight = 540;
    const scale = Math.min(1, maxWidth / screenVideo.videoWidth, maxHeight / screenVideo.videoHeight);
    canvas.width = Math.max(1, Math.round(screenVideo.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(screenVideo.videoHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.drawImage(screenVideo, 0, 0, canvas.width, canvas.height);
    canvas.hidden = false;
    const status = document.getElementById('screen-status');
    if (status) status.textContent = 'تُعرض لقطة الشاشة في هذه الصفحة محليًا فقط، دون إرسال أو حفظ.';
    const describeButton = document.getElementById('screen-describe');
    if (describeButton) describeButton.disabled = isDescribingScreen || !visionModelReady;
  }

  async function describeScreen() {
    const canvas = document.getElementById('screen-preview');
    const status = document.getElementById('screen-status');
    const output = document.getElementById('screen-description');
    const button = document.getElementById('screen-describe');
    if (!canvas?.width || !visionModelReady || isDescribingScreen || !status || !output || !button) return;
    isDescribingScreen = true;
    button.disabled = true;
    output.hidden = false;
    output.textContent = 'جارٍ وصف الصورة باستخدام النموذج المحلي على جهازك...';
    status.textContent = 'أُرسلت هذه اللقطة إلى Ollama المحلي على هذا الكمبيوتر فقط.';
    try {
      const image = canvas.toDataURL('image/jpeg', 0.78).split(',')[1];
      const response = await fetch('/api/describe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image, language: document.getElementById('screen-language')?.value || 'ar-SA' })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'تعذّر وصف اللقطة.');
      output.textContent = result.description;
      status.textContent = 'اكتمل الوصف محليًا. لم تُحفظ الصورة ولم تُرسل إلى الإنترنت.';
      logAction('وصف لقطة شاشة محليًا');
      if (voiceEnabled) speakJarvis(result.description, document.getElementById('screen-language')?.value || activeVoiceLanguage);
    } catch (error) {
      output.textContent = error?.message || 'تعذّر وصف اللقطة.';
      status.textContent = 'لم تُرسل اللقطة إلى خدمة خارجية.';
    } finally {
      isDescribingScreen = false;
      button.disabled = !visionModelReady || !canvas.width;
    }
  }

  function stopScreenShare() {
    if (!screenStream) return;
    clearInterval(screenPreviewTimer);
    screenPreviewTimer = null;
    const stream = screenStream;
    screenStream = null;
    screenVideo = null;
    if (stream) for (const track of stream.getTracks()) track.stop();
    const shareButton = document.getElementById('screen-share');
    const captureButton = document.getElementById('screen-capture');
    const describeButton = document.getElementById('screen-describe');
    const stopButton = document.getElementById('screen-stop');
    if (shareButton) { shareButton.disabled = false; shareButton.textContent = 'اختيار شاشة أو نافذة'; }
    if (captureButton) captureButton.disabled = true;
    if (describeButton) describeButton.disabled = isDescribingScreen || !visionModelReady || !document.getElementById('screen-preview')?.width;
    if (stopButton) stopButton.disabled = true;
    const status = document.getElementById('screen-status');
    if (status) status.textContent = 'توقفت مشاركة الشاشة. لم تُحفظ اللقطة.';
    logAction('إيقاف معاينة الشاشة');
  }

  function openTaskDialog() {
    logAction('فتح نموذج مهمة');
    showDialog('مهمة جديدة', '<p>أضف مهمة محلية إلى قائمة جارفس. لن تُرسل إلى أي خدمة خارجية.</p><form id="task-form"><label class="field-label" for="task-title">عنوان المهمة</label><input class="text-field" id="task-title" maxlength="120" required placeholder="مثال: مراجعة درس الفيزياء"><label class="field-label" for="task-details">تفاصيل (اختياري)</label><textarea class="text-area" id="task-details" maxlength="500" placeholder="اكتب التفاصيل هنا"></textarea><div class="button-row"><button class="primary-button" type="submit">حفظ المهمة محليًا</button></div></form><ul class="list" id="task-list"></ul>');
    renderTasks();
    document.getElementById('task-form').addEventListener('submit', event => {
      event.preventDefault();
      const title = document.getElementById('task-title').value.trim();
      const details = document.getElementById('task-details').value.trim();
      if (!title) return;
      localTasks.unshift({ title, details, done: false });
      saveLocalCollection('tasks', localTasks);
      logAction(`إضافة مهمة: ${title}`);
      document.getElementById('task-title').value = '';
      document.getElementById('task-details').value = '';
      renderTasks();
      sayToast('حُفظت المهمة في هذه الجلسة على الجهاز');
    });
  }

  function renderTasks() {
    const list = document.getElementById('task-list');
    if (!list) return;
    list.replaceChildren();
    if (!localTasks.length) {
      const item = document.createElement('li');
      item.className = 'muted';
      item.textContent = 'لا توجد مهام مضافة في هذه الجلسة.';
      list.append(item);
      return;
    }
    for (const task of localTasks) {
      const item = document.createElement('li');
      item.textContent = `${task.done ? '✓ ' : '○ '}${task.title}${task.details ? ` — ${task.details}` : ''}`;
      item.tabIndex = 0;
      item.title = 'اضغط لتغيير حالة المهمة';
      item.addEventListener('click', () => { task.done = !task.done; saveLocalCollection('tasks', localTasks); renderTasks(); });
      list.append(item);
    }
  }

  function openCalendarDialog() {
    logAction('فتح التقويم المحلي');
    const today = new Intl.DateTimeFormat('ar-KW', { dateStyle: 'full', timeZone: 'Asia/Kuwait' }).format(new Date());
    showDialog('التقويم', `<p>اليوم: <strong>${escapeHtml(today)}</strong></p><p class="muted">هذه مفكرة محلية مؤقتة داخل جارفس، وليست مرتبطة بتقويم خارجي بعد.</p><form id="event-form"><label class="field-label" for="event-title">عنوان الموعد</label><input class="text-field" id="event-title" required maxlength="120" placeholder="مثال: موعد الطبيب"><div class="split"><div><label class="field-label" for="event-date">التاريخ</label><input class="text-field" id="event-date" type="date" required></div><div><label class="field-label" for="event-time">الوقت</label><input class="text-field" id="event-time" type="time" required></div></div><div class="button-row"><button class="primary-button" type="submit">إضافة الموعد</button></div></form><ul class="list" id="event-list"></ul>`);
    const dateInput = document.getElementById('event-date');
    const localToday = new Date();
    dateInput.value = `${localToday.getFullYear()}-${String(localToday.getMonth() + 1).padStart(2, '0')}-${String(localToday.getDate()).padStart(2, '0')}`;
    renderEvents();
    renderNextUp();
    document.getElementById('event-form').addEventListener('submit', event => {
      event.preventDefault();
      const title = document.getElementById('event-title').value.trim();
      const time = document.getElementById('event-time').value;
      const due = new Date(`${dateInput.value}T${time}:00`);
      if (!title || !Number.isFinite(due.getTime()) || due <= new Date()) {
        sayToast('اختر عنوانًا وموعدًا قادمًا، سيدي.');
        return;
      }
      localEvents.push({ title, date: dateInput.value, time });
      saveLocalCollection('events', localEvents);
      if (window.JarvisCore?.addReminder) {
        const tenMinutesBefore = new Date(due.getTime() - 10 * 60 * 1000);
        if (tenMinutesBefore > new Date()) window.JarvisCore.addReminder(`موعدك بعد عشر دقائق: ${title}`, tenMinutesBefore);
        window.JarvisCore.addReminder(`حان موعدك الآن: ${title}`, due);
      }
      logAction('إضافة موعد محلي');
      renderEvents();
      renderNextUp();
      sayToast('أُضيف الموعد وتذكير قبل عشر دقائق وعند وقته.');
    });
  }

  function renderNextUp() {
    const box = document.getElementById('next-up');
    if (!box) return;
    box.replaceChildren();
    const next = localEvents.map(item => ({ ...item, due: new Date(`${item.date}T${item.time}:00`) }))
      .filter(item => Number.isFinite(item.due.getTime()) && item.due > new Date())
      .sort((a, b) => a.due - b.due)[0];
    if (!next) { box.textContent = 'لا توجد مواعيد قادمة'; return; }
    const pill = document.createElement('span');
    pill.className = 'pill';
    const label = document.createElement('b');
    label.textContent = 'القادم';
    pill.append(label, document.createTextNode(` ${next.title} · ${new Intl.DateTimeFormat('ar-KW', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuwait' }).format(next.due)}`));
    box.append(pill);
  }

  function renderEvents() {
    const list = document.getElementById('event-list');
    if (!list) return;
    list.replaceChildren();
    if (!localEvents.length) {
      const item = document.createElement('li'); item.className = 'muted'; item.textContent = 'لا توجد مواعيد مضافة في هذه الجلسة.'; list.append(item); return;
    }
    for (const event of localEvents) {
      const item = document.createElement('li');
      item.textContent = `${event.date} · ${event.time} — ${event.title}`;
      list.append(item);
    }
  }

  function speechRecognitionConstructor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  function selectedVoiceLanguage() {
    return document.getElementById('voice-language')?.value || activeVoiceLanguage;
  }

  function languageLabel(language) {
    return 'العربية';
  }

  async function inspectLocalSpeech(language = selectedVoiceLanguage()) {
    const status = document.getElementById('voice-support');
    const installButton = document.getElementById('voice-install');
    const startButton = document.getElementById('voice-start');
    const Recognition = speechRecognitionConstructor();
    if (!status || !installButton || !startButton) return 'unavailable';

    if (cloudSpeechEnabled()) {
      localSpeechReadyLanguage = language;
      installButton.disabled = true;
      startButton.disabled = false;
      status.textContent = Recognition
        ? 'التعرف عبر خدمة المتصفح مفعّل بطلبك: قد يُرسل المتصفح صوتك إلى خدمته (جوجل في كروم). أوقفه من الخيار أدناه لتعود المعالجة محلية.'
        : 'هذا المتصفح لا يدعم التعرف على الكلام. استخدم كروم أو إيدج، أو اكتب أوامرك.';
      if (!Recognition) startButton.disabled = true;
      return 'cloud';
    }

    localSpeechReadyLanguage = null;
    installButton.disabled = true;
    startButton.disabled = true;
    if (!Recognition || typeof Recognition.available !== 'function' || typeof Recognition.install !== 'function') {
      status.textContent = 'هذا المتصفح لا يوفّر التعرف على الكلام محليًا. لن نستخدم التعرف السحابي كبديل.';
      return 'unsupported';
    }

    try {
      const probe = new Recognition();
      if (!('processLocally' in probe)) {
        status.textContent = 'هذا المتصفح لا يتيح فرض المعالجة على الجهاز. لن نبدأ الاستماع فيه.';
        return 'unsupported';
      }
      const availability = await Recognition.available({ langs: [language], processLocally: true });
      if (availability === 'available') {
        const shortLanguage = language.split('-')[0].toLowerCase();
        const hasLocalOutput = localSpeechVoices().some(voice => voice.lang.toLowerCase().startsWith(shortLanguage));
        status.textContent = hasLocalOutput
          ? `حزمة ${languageLabel(language)} جاهزة، ويوجد صوت محلي للرد. كل الصوت يبقى على هذا الجهاز.`
          : `حزمة التعرف جاهزة، لكن لا يوجد صوت محلي للرد بـ${languageLabel(language)}. أضف صوت ويندوز محليًا ثم أعد الفحص.`;
        if (hasLocalOutput) localSpeechReadyLanguage = language;
        startButton.disabled = !hasLocalOutput;
        return 'available';
      }
      if (availability === 'downloadable') {
        status.textContent = `حزمة ${languageLabel(language)} غير مثبّتة. اضغط «تجهيز اللغة» لتنزيلها إلى هذا الجهاز قبل تشغيل الاستماع.`;
        installButton.disabled = false;
        return 'downloadable';
      }
      if (availability === 'downloading') {
        status.textContent = `حزمة ${languageLabel(language)} قيد التجهيز. انتظر قليلًا ثم أعد الفحص.`;
        return 'downloading';
      }
      status.textContent = `المتصفح لا يوفّر حزمة تعرف محلية للغة ${languageLabel(language)}.`;
      return 'unavailable';
    } catch (error) {
      status.textContent = `تعذّر فحص حزمة اللغة: ${error?.message || 'المتصفح لا يدعم هذه الميزة.'}`;
      return 'error';
    }
  }

  async function installLocalSpeechLanguage() {
    const status = document.getElementById('voice-support');
    const installButton = document.getElementById('voice-install');
    const startButton = document.getElementById('voice-start');
    const Recognition = speechRecognitionConstructor();
    const language = selectedVoiceLanguage();
    if (!Recognition?.install || !status || !installButton || !startButton) return;
    installButton.disabled = true;
    startButton.disabled = true;
    status.textContent = `يجري تجهيز حزمة ${languageLabel(language)} لهذا الجهاز...`;
    try {
      const installed = await Recognition.install({ langs: [language], processLocally: true });
      if (!installed) throw new Error('لم يكتمل تثبيت حزمة اللغة.');
      await inspectLocalSpeech(language);
    } catch (error) {
      status.textContent = `لم تُجهّز حزمة اللغة: ${error?.message || 'حاول مرة أخرى أو اختر المتصفح لاحقًا.'}`;
      installButton.disabled = false;
    }
  }

  function localSpeechVoices() {
    if (!('speechSynthesis' in window)) return [];
    return window.speechSynthesis.getVoices().filter(voice => voice.localService === true);
  }

  function onlineVoicesAllowed() {
    try { return localStorage.getItem('jarvis-online-voice') !== '0'; } catch { return true; }
  }

  const MALE_VOICE = /naayf|nayef|hamed|shakir|majed|maged|tarik|tareq|fahed|salem|taim|hamdan|abdullah|bassel|ahmed|omar|hassan|ali\b|زياد|نايف|حامد|شاكر|ماجد/i;

  // ترتيب أصوات جارفس: الذكر أولًا، ثم السعودية، ثم الأصوات الطبيعية
  function voiceScore(voice) {
    let score = 0;
    if (MALE_VOICE.test(voice.name)) score += 4;
    if (/^ar[-_]sa/i.test(voice.lang)) score += 2;
    if (/natural|neural/i.test(voice.name)) score += 1;
    return score;
  }

  // أصوات الرد: عربي محلي أولًا، ثم عربي من خدمة المتصفح (إن سمحت)، وإلا أي صوت محلي.
  function replyVoices(language = selectedVoiceLanguage()) {
    const all = 'speechSynthesis' in window ? window.speechSynthesis.getVoices() : [];
    const shortLanguage = language.split('-')[0].toLowerCase();
    const arabic = all.filter(voice => voice.lang.toLowerCase().replace('_', '-').startsWith(shortLanguage));
    const rank = list => list.slice().sort((a, b) => voiceScore(b) - voiceScore(a));
    const localArabic = rank(arabic.filter(voice => voice.localService === true));
    const onlineArabic = onlineVoicesAllowed() ? rank(arabic.filter(voice => voice.localService !== true)) : [];
    if (localArabic.length || onlineArabic.length) {
      return { voices: [...localArabic, ...onlineArabic], hasArabic: true, hasLocalArabic: localArabic.length > 0 };
    }
    return { voices: localSpeechVoices(), hasArabic: false, hasLocalArabic: false };
  }

  function refreshSpeechVoices() {
    const select = document.getElementById('voice-output');
    if (!select) return;
    const { voices, hasArabic, hasLocalArabic } = replyVoices();
    const previous = select.value;
    select.replaceChildren();
    if (!voices.length) {
      const option = document.createElement('option');
      option.value = '';
      option.textContent = 'لا يوجد أي صوت على هذا الجهاز';
      select.append(option);
      select.disabled = true;
    } else {
      select.disabled = false;
      for (const voice of voices) {
        const option = document.createElement('option');
        option.value = voice.voiceURI;
        option.textContent = `${voice.name} (${voice.lang})${hasArabic ? (voice.localService ? ' — محلي' : ' — عبر خدمة المتصفح') : ' — غير عربي'}`;
        select.append(option);
      }
      if (previous && voices.some(voice => voice.voiceURI === previous)) select.value = previous;
    }
    const hint = document.getElementById('voice-output-hint');
    if (hint) {
      hint.textContent = hasLocalArabic
        ? ''
        : hasArabic
          ? 'لا يوجد صوت عربي محلي، فأتكلم بصوت عربي من خدمة المتصفح (نص الرد فقط يُرسل إليها). لتثبيت صوت محلي في ويندوز: الإعدادات ← الوقت واللغة ← الكلام ← إضافة أصوات ← العربية.'
          : 'لا يوجد صوت عربي على هذا الجهاز. ثبّته في ويندوز: الإعدادات ← الوقت واللغة ← الكلام ← إضافة أصوات ← العربية، ثم أعد تشغيل المتصفح. وفي كروم أو إيدج يظهر عادةً صوت عربي من خدمة المتصفح عند تفعيل الخيار أعلاه.';
    }
  }

  function setJarvisState(state) {
    document.body.dataset.jarvis = state;
    if (orbSystem) orbSystem.dataset.state = state;
  }

  function cloudSpeechEnabled() {
    try { return localStorage.getItem('jarvis-cloud-speech') === '1'; } catch { return false; }
  }

  function setMicMessage(text) {
    if (micMessage) micMessage.textContent = text;
  }

  function stopClapWake() {
    if (clapFrame) cancelAnimationFrame(clapFrame);
    clapFrame = 0;
    clapAnalyser = null;
    clapStream?.getTracks().forEach(track => track.stop());
    clapStream = null;
    if (clapContext && clapContext.state !== 'closed') clapContext.close().catch(() => {});
    clapContext = null;
    const button = document.getElementById('clap-toggle');
    if (button) button.textContent = 'تفعيل الاستيقاظ بالتصفيق';
  }

  async function toggleClapWake(button) {
    if (clapStream) {
      stopClapWake();
      sayToast('أُوقف رصد التصفيق.');
      return;
    }
    if (!voiceEnabled) {
      sayToast('فعّل الاستماع إلى جارفس أولًا، ثم شغّل رصد التصفيق.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) {
      sayToast('رصد التصفيق غير مدعوم في هذا المتصفح.');
      return;
    }
    try {
      clapStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      clapContext = new AudioContext();
      clapAnalyser = clapContext.createAnalyser();
      clapAnalyser.fftSize = 512;
      clapAnalyser.smoothingTimeConstant = 0;
      clapContext.createMediaStreamSource(clapStream).connect(clapAnalyser);
      button.textContent = 'إيقاف رصد التصفيق';
      setMicMessage('جارفس يستمع. قل «جارفس» أو صفّق مرة واحدة.');
      micIndicator.hidden = false;
      sayToast('رصد التصفيق يعمل بعد إذنك للميكروفون.');
      const samples = new Uint8Array(clapAnalyser.fftSize);
      const detect = () => {
        if (!clapAnalyser) return;
        clapAnalyser.getByteTimeDomainData(samples);
        let energy = 0;
        for (const sample of samples) { const value = (sample - 128) / 128; energy += value * value; }
        const now = performance.now();
        if (Math.sqrt(energy / samples.length) > 0.28 && now - lastClapAt > 900) {
          lastClapAt = now;
          awaitingCommand = true;
          setMicMessage('سمعت التصفيق، تفضل.');
          speakJarvis('نعم، تفضل يا سيدي.');
          clearTimeout(commandTimeout);
          commandTimeout = setTimeout(() => { awaitingCommand = false; }, 10000);
        }
        clapFrame = requestAnimationFrame(detect);
      };
      detect();
      logAction('تفعيل رصد التصفيق المحلي');
    } catch (error) {
      stopClapWake();
      sayToast(error?.name === 'NotAllowedError' ? 'لم تسمح للميكروفون. فعّل الإذن ثم أعد المحاولة.' : 'تعذّر بدء رصد التصفيق.');
    }
  }

  function normalizeVoiceText(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[ً-ٰٟـ]/g, '')
      .replace(/[.,!?؟،؛:"'«»“”()\[\]{}]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function findWakeWord(transcript) {
    const text = String(transcript || '').trim();
    const match = text.match(/(?:jarvis|جارفس|جارفيس|جرفس|جارفز|جارفيز)/i);
    if (!match) return null;
    const remainder = text.slice(match.index + match[0].length).replace(/^[\s,.:;!?؟،؛-]+/, '').trim();
    return { remainder };
  }

  // كروم يقطع النطق الطويل بعد نحو 15 ثانية، فنقسّم الكلام إلى جمل قصيرة
  function splitForSpeech(text) {
    const sentences = text.split(/(?<=[.!؟?؛\n])\s+/).map(part => part.trim()).filter(Boolean);
    const chunks = [];
    for (const sentence of sentences) {
      const last = chunks[chunks.length - 1];
      if (last && (last + ' ' + sentence).length <= 170) chunks[chunks.length - 1] = `${last} ${sentence}`;
      else if (sentence.length <= 170) chunks.push(sentence);
      else for (let index = 0; index < sentence.length; index += 170) chunks.push(sentence.slice(index, index + 170));
    }
    return chunks.length ? chunks : [text];
  }

  function speakJarvis(text, language = activeVoiceLanguage) {
    if (!text || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    const run = () => {
      const selectedUri = document.getElementById('voice-output')?.value;
      const { voices } = replyVoices(language);
      const voice = voices.find(item => item.voiceURI === selectedUri) || voices[0];
      const chunks = splitForSpeech(String(text));
      synth.cancel();
      chunks.forEach((chunk, index) => {
        const utterance = new SpeechSynthesisUtterance(chunk);
        utterance.lang = voice ? voice.lang : 'ar-SA';
        if (voice) utterance.voice = voice;
        utterance.rate = 0.96;
        utterance.pitch = 0.92;
        if (index === 0) utterance.onstart = () => { speechOutputActive = true; setJarvisState('speaking'); };
        const finish = () => { speechOutputActive = false; setJarvisState(voiceEnabled ? 'listening' : 'idle'); };
        if (index === chunks.length - 1) utterance.onend = finish;
        utterance.onerror = finish;
        synth.speak(utterance);
      });
    };
    // الأصوات تُحمَّل متأخرة في كروم: ننتظرها لحظة إن لم تكن جاهزة
    if (synth.getVoices().length) { run(); return; }
    let started = false;
    const go = () => { if (started) return; started = true; run(); };
    synth.addEventListener?.('voiceschanged', go, { once: true });
    setTimeout(go, 1200);
  }

  function voiceReply(text, language = 'ar-SA') {
    const textReply = document.getElementById('voice-text-reply');
    if (textReply) textReply.textContent = text;
    setMicMessage(text);
    speakJarvis(text, language);
  }

  function scheduleRecognitionRestart() {
    clearTimeout(restartTimeout);
    if (!voiceEnabled || isRecognizing || !recognition) return;
    restartTimeout = setTimeout(() => {
      if (!voiceEnabled || isRecognizing || !recognition) return;
      try { recognition.start(); } catch { /* قد تكون الجلسة تعمل بالفعل. */ }
    }, 600);
  }

  function runVoiceCommand(command) {
    awaitingCommand = false;
    clearTimeout(commandTimeout);
    askLocalJarvis(command, 'voice');
  }

  // كل الأوامر والأسئلة تمر إلى عقل جارفس (jarvis-core.js)
  async function askLocalJarvis(question, source = 'text') {
    if (!window.JarvisCore) {
      sayToast('لم يُحمَّل عقل جارفس. أعد تحميل الصفحة.');
      return;
    }
    return window.JarvisCore.process(question, { source });
  }

  function handleVoiceTranscript(transcript) {
    if (!voiceEnabled) return;
    if (awaitingCommand) {
      runVoiceCommand(transcript);
      return;
    }
    const wakeWord = findWakeWord(transcript);
    if (!wakeWord) return;
    const remainder = wakeWord.remainder;
    if (remainder) {
      runVoiceCommand(remainder);
      return;
    }

    awaitingCommand = true;
    setMicMessage('أنا معك، تفضل.');
    speakJarvis('نعم، تفضل.');
    clearTimeout(commandTimeout);
    commandTimeout = setTimeout(() => {
      awaitingCommand = false;
      if (voiceEnabled) setMicMessage('أستمع لكلمة «جارفس»...');
    }, 10000);
  }

  function startLocalMic() {
    const Recognition = speechRecognitionConstructor();
    const language = selectedVoiceLanguage();
    if (!Recognition) {
      sayToast('المتصفح لا يدعم التعرف المحلي على الكلام. لن نرسل صوتك إلى خدمة خارجية.');
      return;
    }
    const useCloud = cloudSpeechEnabled();
    if (!useCloud && localSpeechReadyLanguage !== language) {
      sayToast('انتظر اكتمال فحص اللغة، ثم اضغط تشغيل الاستماع مرة أخرى.');
      return;
    }
    try {
      recognition = new Recognition();
      if (!useCloud) {
        if (!('processLocally' in recognition)) throw new Error('لا يدعم المتصفح فرض المعالجة المحلية.');
        recognition.processLocally = true;
      }
      recognition.lang = language;
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => {
        isRecognizing = true;
        micIndicator.hidden = false;
        setJarvisState('listening');
        setMicMessage(useCloud ? 'أستمع لكلمة «جارفس»...' : 'أستمع محليًا لكلمة «جارفس»...');
        sayToast('بدأ الاستماع المحلي. قل «جارفس» أو «جارفس».');
      };
      recognition.onresult = event => {
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          if (result.isFinal && result[0]?.transcript) handleVoiceTranscript(result[0].transcript);
        }
      };
      recognition.onerror = event => {
        if (event.error === 'aborted' || event.error === 'no-speech') return;
        if (event.error === 'not-allowed') {
          voiceEnabled = false;
          micIndicator.hidden = true;
          showDialog('إذن الميكروفون مطلوب', `<p>لم يبدأ الاستماع. اسمح للمتصفح باستخدام الميكروفون لهذا الموقع، ثم حاول مرة أخرى.</p><div class="consent-box">جارفس يطلب الميكروفون فقط بعد ضغط زر التشغيل، ويشترط التعرف المحلي. لن يتحول إلى خدمة سحابية.</div>`);
          return;
        }
        if (event.error === 'audio-capture') {
          voiceEnabled = false;
          micIndicator.hidden = true;
          showDialog('الميكروفون غير متاح', `<p>لم يجد المتصفح ميكروفونًا صالحًا. تأكد أن ميكروفون اللابتوب يعمل وأن تطبيقًا آخر لا يحتكره، ثم أعد المحاولة.</p>`);
          return;
        }
        if (event.error === 'service-not-allowed' || event.error === 'language-not-supported') {
          voiceEnabled = false;
          micIndicator.hidden = true;
          showDialog('التعرف المحلي غير متاح', `<p>أوقف المتصفح التعرف على الكلام محليًا أو لم يجد حزمة اللغة المحددة.</p><div class="consent-box">لم نستخدم خدمة سحابية بدلًا منه. اختر لغة مدعومة أو متصفحًا يدعم حزم الكلام المحلية.</div>`);
          return;
        }
        if (event.error === 'network') {
          voiceEnabled = false;
          micIndicator.hidden = true;
          showDialog('التعرف المحلي توقف', `<p>المتصفح حاول استخدام خدمة كلام عبر الإنترنت، لذلك أوقف جارفس الاستماع ولم يرسل صوتك إليها.</p><div class="consent-box">استخدم متصفحًا يدعم حزم التعرف المحلية وثبّت حزمة اللغة المطلوبة.</div>`);
          return;
        }
        sayToast(`توقف التعرف المحلي (${event.error}).`);
      };
      recognition.onend = () => {
        isRecognizing = false;
        scheduleRecognitionRestart();
      };
      voiceEnabled = true;
      activeVoiceLanguage = language;
      closeDialog();
      recognition.start();
      logAction('بدء الاستماع الصوتي المحلي');
    } catch (error) {
      voiceEnabled = false;
      isRecognizing = false;
      showDialog('تعذّر بدء الصوت المحلي', `<p>${escapeHtml(error?.message || 'لم يبدأ التعرف على الكلام.')}</p><div class="consent-box">تأكد من إذن الميكروفون، ومن دعم المتصفح للتعرف على الكلام على الجهاز وحزمة اللغة المختارة.</div>`);
    }
  }

  function stopLocalMic() {
    stopClapWake();
    voiceEnabled = false;
    awaitingCommand = false;
    clearTimeout(commandTimeout);
    clearTimeout(restartTimeout);
    if (recognition) {
      recognition.onend = null;
      recognition.onresult = null;
      recognition.onerror = null;
      try { recognition.abort(); } catch { /* The recognition session may already be closed. */ }
    }
    recognition = null;
    isRecognizing = false;
    speechOutputActive = false;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    micIndicator.hidden = true;
    setJarvisState('idle');
    logAction('إيقاف الاستماع الصوتي المحلي');
    sayToast('توقف الاستماع وأُلغي الرد الصوتي الجاري.');
  }

  function voiceDialog() {
    showDialog('المحادثة مع جارفس', `<p>اختر لغة الميكروفون ثم فعّل الاستماع. قل «جارفس» لتبدأ. يمكنك أيضًا كتابة أسئلتك؛ يختار جارفس النموذج المتاح تلقائيًا.</p>
      <form id="preferred-name-form"><label class="field-label" for="preferred-name">كيف تحب أناديك؟</label><div class="split"><input class="text-field" id="preferred-name" maxlength="40" placeholder="يا عمر، يا صديقي، Boss، bro"><button class="secondary-button" type="submit">حفظ اللقب</button></div></form>
      <p class="muted">أو قل: «جارفس، ناديني يا عمر». يُحفظ تفضيلك على هذا الجهاز فقط. اترك الخانة فارغة واختر حفظ اللقب لإزالة الاسم.</p>
      <label class="field-label" for="voice-language">لغة الكلام والتعرّف</label>
      <select class="text-field" id="voice-language"><option value="ar-SA">العربية</option></select>
      <label class="field-label" for="voice-output">صوت الرد المحلي</label>
      <select class="text-field" id="voice-output"><option value="">جارٍ فحص الأصوات المحلية...</option></select>
      <p class="muted" id="voice-output-hint" aria-live="polite"></p>
      <label class="check-row"><input type="checkbox" id="voice-online"> اسمح لجارفس بالكلام بصوت عربي من خدمة المتصفح عند عدم وجود صوت عربي محلي (نص الرد فقط يُرسل)</label>
      <label class="check-row"><input type="checkbox" id="voice-cloud"> اسمح بالتعرف على الكلام عبر خدمة المتصفح (أسهل وأدق، لكن قد يُرسل المتصفح صوتك إلى خدمته)</label>
      <div class="consent-box" id="voice-support" aria-live="polite">جارٍ فحص دعم التعرف المحلي وحزمة اللغة...</div>
      <div class="button-row"><button class="primary-button" id="voice-start" type="button" disabled>تفعيل الاستماع إلى جارفس</button><button class="secondary-button" id="clap-toggle" type="button">تفعيل الاستيقاظ بالتصفيق</button><button class="secondary-button" id="voice-mic-test" type="button">فحص الميكروفون</button><button class="secondary-button" id="voice-install" type="button" disabled>تجهيز اللغة على هذا الجهاز</button><button class="secondary-button" id="voice-check" type="button">إعادة فحص اللغة</button><button class="secondary-button" id="voice-test" type="button">اختبار الرد الصوتي</button></div>
      <form id="voice-text-form"><label class="field-label" for="voice-text-command">اكتب سؤالك بالعربية أو الإنجليزية</label><div class="split"><input class="text-field" id="voice-text-command" maxlength="240" placeholder="مثال: اشرح لي الكسور / Explain fractions" required><button class="primary-button" type="submit">إرسال</button></div></form><p class="consent-box" id="voice-text-reply" aria-live="polite">قد يُرسل نص المحادثة إلى خدمة خارجية إذا كان لها مفتاح محفوظ في إعدادك؛ وإلا يستخدم Jarvis النموذج المحلي على هذا الكمبيوتر.</p>
      <p class="muted">الميكروفون يعمل فقط إذا كان المتصفح يوفّر التعرف المحلي وحزمة اللغة. إن لم توجد حزمة عربية، يمكنك استخدام الكتابة الآن من دون تغيير لغة ويندوز. الصوت العربي المنطوق يحتاج صوتًا عربيًا محليًا مثبتًا؛ لن نستخدم صوتًا سحابيًا.</p>`, []);
    const preferredNameInput = document.getElementById('preferred-name');
    try { preferredNameInput.value = JSON.parse(localStorage.getItem('jarvis-preferred-name-v1') || '""') || ''; } catch { preferredNameInput.value = ''; }
    document.getElementById('preferred-name-form').addEventListener('submit', event => {
      event.preventDefault();
      const preferredName = preferredNameInput.value.replace(/[^\p{L}\p{M}\p{N} ._'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40);
      try { localStorage.setItem('jarvis-preferred-name-v1', JSON.stringify(preferredName)); } catch { /* التخزين غير متاح */ }
      preferredNameInput.value = preferredName;
      sayToast(preferredName ? `حفظت طريقة مناداتك: ${preferredName}` : 'أزلت اللقب المحفوظ.');
    });
    activeVoiceLanguage = selectedVoiceLanguage();
    document.getElementById('voice-language').addEventListener('change', event => {
      activeVoiceLanguage = event.target.value;
      refreshSpeechVoices();
      inspectLocalSpeech(activeVoiceLanguage);
    });
    const onlineBox = document.getElementById('voice-online');
    onlineBox.checked = onlineVoicesAllowed();
    onlineBox.addEventListener('change', () => {
      try { localStorage.setItem('jarvis-online-voice', onlineBox.checked ? '1' : '0'); } catch { /* التخزين غير متاح */ }
      refreshSpeechVoices();
      inspectLocalSpeech(activeVoiceLanguage);
    });
    const cloudBox = document.getElementById('voice-cloud');
    cloudBox.checked = cloudSpeechEnabled();
    cloudBox.addEventListener('change', () => {
      try { localStorage.setItem('jarvis-cloud-speech', cloudBox.checked ? '1' : '0'); } catch { /* التخزين غير متاح */ }
      inspectLocalSpeech(activeVoiceLanguage);
    });
    document.getElementById('voice-start').addEventListener('click', startLocalMic);
    document.getElementById('clap-toggle').addEventListener('click', event => toggleClapWake(event.currentTarget));
    document.getElementById('voice-mic-test').addEventListener('click', testMicrophone);
    document.getElementById('voice-text-form').addEventListener('submit', event => {
      event.preventDefault();
      const input = document.getElementById('voice-text-command');
      const command = input.value.trim();
      if (!command) return;
      input.value = '';
      askLocalJarvis(command, 'text');
    });
    document.getElementById('voice-install').addEventListener('click', installLocalSpeechLanguage);
    document.getElementById('voice-check').addEventListener('click', () => inspectLocalSpeech(activeVoiceLanguage));
    document.getElementById('voice-test').addEventListener('click', () => {
      refreshSpeechVoices();
      speakJarvis('مرحبًا سيدي، أنا جارفس. هكذا أتكلم معك بالعربية.');
    });
    refreshSpeechVoices();
    inspectLocalSpeech(activeVoiceLanguage);
  }

  // زر «تحدث مع جارفس»: يستمع لأمر واحد بدون كلمة التنبيه
  function listenOnce() {
    if (voiceEnabled) {
      awaitingCommand = true;
      setMicMessage('أنا معك، تفضل.');
      speakJarvis('تفضل، سيدي.');
      return;
    }
    const Recognition = speechRecognitionConstructor();
    if (!Recognition) {
      sayToast('هذا المتصفح لا يدعم التعرف على الكلام. استخدم كروم أو إيدج، أو اكتب أمرك في الشريط.');
      document.getElementById('cmd-input')?.focus();
      return;
    }
    const useCloud = cloudSpeechEnabled();
    const single = new Recognition();
    if (!useCloud) {
      if (!('processLocally' in single)) {
        voiceDialog();
        sayToast('لتتحدث مع جارفس فعّل «التعرف عبر خدمة المتصفح» أو اكتب أمرك في الشريط.');
        return;
      }
      single.processLocally = true;
    }
    single.lang = 'ar-SA';
    single.continuous = false;
    single.interimResults = false;
    single.maxAlternatives = 1;
    let heard = false;
    single.onstart = () => { setJarvisState('listening'); sayToast('أسمعك، سيدي… تحدث الآن.'); };
    single.onresult = event => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (!transcript) return;
      heard = true;
      askLocalJarvis(transcript, 'voice');
    };
    single.onerror = event => {
      setJarvisState('idle');
      if (event.error === 'no-speech' || event.error === 'aborted') { sayToast('لم أسمع شيئًا، سيدي. اضغط وتحدث مرة أخرى.'); return; }
      if (event.error === 'not-allowed') { showDialog('إذن الميكروفون مطلوب', '<p>اسمح للمتصفح باستخدام الميكروفون لهذا الموقع من رمز القفل بجانب العنوان، ثم أعد المحاولة.</p>', [{ label: 'إغلاق', onClick: closeDialog }]); return; }
      if (event.error === 'language-not-supported' || event.error === 'service-not-allowed' || event.error === 'network') { voiceDialog(); sayToast('فعّل «التعرف عبر خدمة المتصفح» أو ثبّت حزمة اللغة العربية.'); return; }
      sayToast(`تعذّر الاستماع (${event.error}). يمكنك الكتابة في الشريط.`);
    };
    single.onend = () => { if (!heard && document.body.dataset.jarvis === 'listening') setJarvisState('idle'); };
    try { single.start(); } catch { sayToast('الميكروفون مشغول. أعد المحاولة بعد لحظة.'); }
  }

  async function testMicrophone() {
    const status = document.getElementById('voice-support');
    if (!navigator.mediaDevices?.getUserMedia) {
      if (status) status.textContent = 'المتصفح لا يتيح فحص الميكروفون هنا. افتح الموقع من Start Jarvis.cmd في متصفح يدعم الموقع المحلي.';
      return;
    }
    if (status) status.textContent = 'بانتظار إذنك لفحص الميكروفون؛ لن يُسجّل أو يُرسل أي صوت.';
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const track = stream.getAudioTracks()[0];
      if (status) status.textContent = `الميكروفون متصل${track?.label ? `: ${track.label}` : ''}. لم يُسجّل الصوت ولم يُرسل.`;
      logAction('فحص الميكروفون محليًا');
    } catch (error) {
      const reason = error?.name === 'NotAllowedError'
        ? 'لم يُسمح للموقع باستخدام الميكروفون. اسمح به لهذا الموقع ثم أعد الفحص.'
        : error?.name === 'NotFoundError'
          ? 'لم يعثر المتصفح على ميكروفون. تحقق من توصيله أو من إعدادات الجهاز.'
          : `تعذّر فحص الميكروفون (${error?.name || 'خطأ غير معروف'}).`;
      if (status) status.textContent = reason;
    } finally {
      stream?.getTracks().forEach(track => track.stop());
    }
  }

  if ('speechSynthesis' in window) {
    window.speechSynthesis.addEventListener('voiceschanged', () => {
      refreshSpeechVoices();
      if (document.getElementById('voice-support')) inspectLocalSpeech(activeVoiceLanguage);
    });
  }

  function openWhatsApp() {
    showDialog('إعداد رسالة واتساب', `<p>اكتب الرقم الدولي ونص الرسالة. سيعرض جارفس الرقم والرسالة عليك أولًا؛ بعدها يفتح محادثة واتساب برسالة جاهزة، وتضغط أنت «إرسال» داخل واتساب.</p><form id="whatsapp-draft-form"><label class="field-label" for="wa-phone">رقم المستلم الدولي</label><input class="text-field" id="wa-phone" inputmode="tel" autocomplete="tel" required maxlength="20" placeholder="مثال: 9655XXXXXXX"><label class="field-label" for="wa-message">نص الرسالة</label><textarea class="text-area" id="wa-message" maxlength="4000" required placeholder="اكتب الرسالة بالعربي"></textarea><div class="button-row"><button class="primary-button" type="submit">مراجعة الرسالة</button></div></form><div class="consent-box">لا يقرأ جارفس الرسائل الواردة ولا يرسل تلقائيًا. الرقم والرسالة يذهبان إلى واتساب فقط بعد مراجعتك وضغطك زر فتح المحادثة.</div>`);
    document.getElementById('whatsapp-draft-form').addEventListener('submit', event => {
      event.preventDefault();
      const phone = document.getElementById('wa-phone').value.replace(/[^\d]/g, '');
      const message = document.getElementById('wa-message').value.trim();
      if (phone.length < 8 || phone.length > 15 || !message) { sayToast('اكتب رقمًا دوليًا صحيحًا ورسالة.'); return; }
      showDialog('راجع قبل فتح واتساب', `<p>المستلم: <strong dir="ltr">${escapeHtml(phone)}</strong></p><p>نص الرسالة:</p><div class="consent-box" dir="auto">${escapeHtml(message).replace(/\n/g, '<br>')}</div><p>فتح الرابط يشارك الرقم ونص المسودة مع واتساب لعرضهما في المحادثة. لن تُرسل الرسالة حتى تضغط «إرسال» داخل واتساب.</p>`, [
        { label: 'فتح المحادثة بالمسودة', kind: 'primary', onClick: () => {
          const opened = openExternal(`https://wa.me/${encodeURIComponent(phone)}?text=${encodeURIComponent(message)}`);
          if (!opened) { sayToast('اسمح بفتح تبويب جديد من المتصفح.'); return; }
          logAction(`تجهيز مسودة واتساب للرقم المنتهي بـ${phone.slice(-4)}`);
          closeDialog();
        } },
        { label: 'تعديل', onClick: openWhatsApp },
        { label: 'إلغاء', onClick: closeDialog }
      ]);
    });
  }

  function openNetworkStatus() {
    const online = navigator.onLine;
    showDialog('اتصال الإنترنت', `${card('حالة المتصفح', online ? 'متصل بالشبكة' : 'غير متصل بالشبكة', online ? 'المتصفح يرى اتصالًا بالشبكة؛ هذا لا يضمن أن كل المواقع تعمل.' : 'المتصفح لا يرى اتصالًا بالشبكة.')}<p>جارفس يعرض الحالة ويفتح إعدادات ويندوز؛ صفحة الويب لا تغيّر اتصال Wi‑Fi بنفسها.</p>`, [
      { label: 'إعدادات الشبكة في ويندوز', kind: 'primary', onClick: () => { window.location.href = 'ms-settings:network'; logAction('فتح إعدادات شبكة ويندوز بطلب المستخدم'); } },
      { label: 'تحديث الحالة', onClick: openNetworkStatus },
      { label: 'إغلاق', onClick: closeDialog }
    ]);
  }

  function weatherDescription(code) {
    const descriptions = { 0: 'سماء صافية', 1: 'غالبًا صافي', 2: 'غائم جزئيًا', 3: 'غائم', 45: 'ضباب', 48: 'ضباب متجمّد', 51: 'رذاذ خفيف', 53: 'رذاذ متوسط', 55: 'رذاذ كثيف', 61: 'مطر خفيف', 63: 'مطر متوسط', 65: 'مطر غزير', 71: 'ثلج خفيف', 73: 'ثلج متوسط', 75: 'ثلج كثيف', 80: 'زخات مطر خفيفة', 81: 'زخات مطر', 82: 'زخات مطر غزيرة', 95: 'عاصفة رعدية', 96: 'عاصفة رعدية مع بَرَد', 99: 'عاصفة رعدية قوية مع بَرَد' };
    return descriptions[code] || 'حالة جوية متغيرة';
  }

  function openLocationWeather() {
    showDialog('الموقع والطقس', `<p>اضغط الزر ليطلب المتصفح إذن الموقع. لجلب الطقس تُرسل الإحداثيات إلى Open‑Meteo؛ جارفس لا يحفظ موقعك.</p><div class="consent-box">خدمة الطقس مجانية للاستخدام الشخصي ولا تحتاج مفتاح API، لكنها تحتاج الإنترنت. يمكنك رفض إذن الموقع.</div><div id="location-weather-result" class="consent-box" aria-live="polite">لم يُطلب موقعك بعد.</div>`, [
      { label: 'اعرض موقعي والطقس', kind: 'primary', onClick: getLocationAndWeather },
      { label: 'إغلاق', onClick: closeDialog }
    ]);
  }

  function getLocationAndWeather() {
    const result = document.getElementById('location-weather-result');
    if (!navigator.geolocation) { if (result) result.textContent = 'هذا المتصفح لا يدعم تحديد الموقع.'; return; }
    if (result) result.textContent = 'بانتظار إذنك من المتصفح لتحديد الموقع…';
    navigator.geolocation.getCurrentPosition(async position => {
      const { latitude, longitude } = position.coords;
      if (result) result.textContent = `موقعك التقريبي: ${latitude.toFixed(3)}, ${longitude.toFixed(3)}. جارٍ جلب الطقس…`;
      try {
        const params = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), current: 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m', temperature_unit: 'celsius', wind_speed_unit: 'kmh', timezone: 'auto' });
        const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
        if (!response.ok) throw new Error('weather');
        const data = await response.json();
        const now = data.current;
        if (!now) throw new Error('weather');
        const summary = `موقعك التقريبي: ${latitude.toFixed(3)}, ${longitude.toFixed(3)}<br>الطقس الآن: ${weatherDescription(now.weather_code)}<br>الحرارة: ${Math.round(now.temperature_2m)}°م (المحسوسة ${Math.round(now.apparent_temperature)}°م)<br>الرطوبة: ${Math.round(now.relative_humidity_2m)}٪ · الرياح: ${Math.round(now.wind_speed_10m)} كم/س`;
        if (result) result.innerHTML = summary;
        logAction('عرض الطقس والموقع بعد إذن المتصفح');
      } catch { if (result) result.textContent = 'تعذّر جلب الطقس. تحقق من الإنترنت ثم حاول مرة أخرى.'; }
    }, error => {
      const message = error.code === 1 ? 'لم تسمح للموقع بتحديد موقعك. يمكنك السماح من رمز القفل بجانب عنوان الصفحة.' : 'تعذّر تحديد الموقع. تحقق من إعداد الموقع في ويندوز والمتصفح.';
      if (result) result.textContent = message;
    }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
  }

  function openSearchDialog() {
    showDialog('بحث على الويب', '<p>اكتب عبارة البحث. عند الضغط على زر البحث، تُفتح النتائج في Google في تبويب جديد.</p><form id="search-form"><label class="field-label" for="search-query">عبارة البحث</label><input class="text-field" id="search-query" required maxlength="240" placeholder="اكتب ما تريد البحث عنه"><div class="button-row"><button class="primary-button" type="submit">بحث على الويب</button></div></form>');
    document.getElementById('search-form').addEventListener('submit', event => {
      event.preventDefault();
      const query = document.getElementById('search-query').value.trim();
      if (!query) return;
      logAction(`بحث على الويب: ${query}`);
      const opened = openExternal(`https://www.google.com/search?q=${encodeURIComponent(query)}`);
      if (!opened) { sayToast('اسمح بفتح تبويب جديد من المتصفح.'); return; }
      closeDialog();
    });
    document.getElementById('search-query').focus();
  }

  function openFeed() {
    const body = recentActions.length
      ? `<p>أحدث التفاعلات في هذه الجلسة:</p><ul class="list">${recentActions.map(item => `<li>${escapeHtml(item.time)} — ${escapeHtml(item.label)}</li>`).join('')}</ul>`
      : '<p>لا توجد أنشطة مسجلة بعد. سنعرض هنا الإجراءات التي تنفذها من الواجهة.</p>';
    showDialog('سجل النشاط المحلي', `${body}<p class="muted">هذا السجل مؤقت داخل الجلسة، ولا تُحفظ فيه صور الشاشة أو محتوى الرسائل.</p>`);
  }

  function openSettings() {
    showDialog('الإعدادات والصلاحيات', `${card('الكاميرا', 'غير مفعّلة', 'سيطلب جارفس إذنها عند استخدام ميزة الرؤية.')} ${card('الميكروفون', voiceEnabled ? 'استماع محلي يعمل' : 'متوقف', voiceEnabled ? 'يبحث محليًا عن كلمة جارفس.' : 'يبدأ بعد ضغط زر الصوت ومنح إذن المتصفح.')} ${card('الخدمة الخارجية', 'اختيارية', 'المعالجة المحلية هي الافتراضية. أضف مفتاحًا واحدًا اختياريًا من الإعدادات.')} ${card('واتساب', 'غير متصل', 'الحساب الشخصي غير مرتبط؛ لا يرسل جارفس رسائل.')}<div class="consent-box">أي إذن للميكروفون أو مشاركة الشاشة يطلبه المتصفح عند استخدام الميزة. تغييرات الأجهزة تتطلب موافقتك.</div>`);
  }

  async function deviceStatus() {
    try { const response = await fetch('/api/devices/status', { cache: 'no-store' }); return response.ok ? response.json() : {}; }
    catch { return {}; }
  }

  async function runDeviceAction(payload, label) {
    if (!window.confirm(`هل توافق على تنفيذ هذا الإجراء الآن؟\n\n${label}`)) return false;
    try {
      const response = await fetch('/api/devices/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر تنفيذ الإجراء.');
      sayToast('تم تنفيذ الإجراء بعد موافقتك.');
      logAction(label);
      return true;
    } catch (error) { sayToast(error.message); return false; }
  }

  async function openDeviceControl() {
    const status = await deviceStatus();
    showDialog('لوحة الأجهزة', `<p>كل إجراء يطلب موافقتك مباشرة قبل التنفيذ. إعدادات الربط تحفظ على هذا الكمبيوتر في ملف مستثنى من GitHub.</p>
      ${card('الكمبيوتر', 'متصل محليًا', 'فتح إعدادات Windows أو معاينة الشاشة بإذنك.')}
      ${card('الطابعة', status.printer ? 'مهيأة' : 'تحتاج اسمًا اختياريًا', 'الطباعة تتطلب تأكيدًا مستقلًا قبل إرسال النص للطابعة.')}
      ${card('المنزل والتلفزيون', status.homeAssistant ? 'Home Assistant مهيأ' : 'غير مربوط', 'استخدم Home Assistant مع عنوان الخادم ورمز وصول محلي.')}
      ${card('الهاتف والإشعارات', status.ntfy ? 'قناة الإشعارات مهيأة' : 'غير مربوط', 'الإشعار يرسل نصًا فقط بعد موافقتك.')}
      ${card('تشغيل الأجهزة', status.wakeOnLan ? 'Wake-on-LAN مهيأ' : 'غير مربوط', 'يرسل حزمة تشغيل إلى عنوان الجهاز المحفوظ.')}
      <div class="button-row quick-access-actions"><button class="primary-button" id="device-screen" type="button">معاينة الشاشة</button><button class="secondary-button" id="device-computer-settings" type="button">إعدادات الكمبيوتر</button><button class="primary-button" id="device-print" type="button">طباعة نص تجريبي</button><button class="secondary-button" id="device-printer-settings" type="button">إعدادات الطابعة</button><button class="secondary-button" id="device-network-settings" type="button">إعدادات الإنترنت</button><button class="secondary-button" id="device-config" type="button">إعدادات ربط الأجهزة</button></div>
      <div class="split"><label class="field-label" for="device-entity">مُعرّف جهاز المنزل (مثل light.living_room)</label><input class="text-field" id="device-entity" placeholder="light.living_room"><button class="secondary-button" id="device-light-on" type="button">تشغيل الضوء</button><button class="secondary-button" id="device-light-off" type="button">إطفاء الضوء</button></div>
      <div class="split"><button class="secondary-button" id="device-tv-on" type="button">تشغيل التلفزيون المرتبط</button><button class="secondary-button" id="device-tv-off" type="button">إيقاف التلفزيون المرتبط</button></div>
      <div class="split"><label class="field-label" for="device-message">نص إشعار الهاتف</label><input class="text-field" id="device-message" maxlength="1000" placeholder="اكتب الإشعار"><button class="secondary-button" id="device-notify" type="button">إرسال الإشعار</button></div>
      <button class="secondary-button" id="device-wake" type="button">إرسال أمر تشغيل للجهاز</button>
      <p class="muted">الربط المباشر بالطابعة والتلفزيون والهاتف يحتاج إعدادًا وبيانات جهازك. الأزرار لا تدّعي الاتصال قبل اكتماله.</p>`);
    document.getElementById('device-screen').addEventListener('click', () => { closeDialog(); openScreenVision(); });
    document.getElementById('device-computer-settings').addEventListener('click', () => openWindowsSettings('ms-settings:system', 'الكمبيوتر'));
    document.getElementById('device-printer-settings').addEventListener('click', () => openWindowsSettings('ms-settings:printers', 'الطابعات'));
    document.getElementById('device-network-settings').addEventListener('click', () => openWindowsSettings('ms-settings:network', 'الإنترنت'));
    document.getElementById('device-print').addEventListener('click', () => runDeviceAction({ action: 'print', text: 'صفحة اختبار للطابعة · جارفس' }, 'طباعة صفحة اختبار'));
    document.getElementById('device-light-on').addEventListener('click', () => runDeviceAction({ action: 'home_assistant', domain: 'light', service: 'turn_on', entityId: document.getElementById('device-entity').value.trim() }, 'تشغيل ضوء المنزل'));
    document.getElementById('device-light-off').addEventListener('click', () => runDeviceAction({ action: 'home_assistant', domain: 'light', service: 'turn_off', entityId: document.getElementById('device-entity').value.trim() }, 'إطفاء ضوء المنزل'));
    document.getElementById('device-tv-on').addEventListener('click', () => runDeviceAction({ action: 'home_assistant', domain: 'media_player', service: 'turn_on', entityId: document.getElementById('device-entity').value.trim() }, 'تشغيل التلفزيون المرتبط'));
    document.getElementById('device-tv-off').addEventListener('click', () => runDeviceAction({ action: 'home_assistant', domain: 'media_player', service: 'turn_off', entityId: document.getElementById('device-entity').value.trim() }, 'إيقاف التلفزيون المرتبط'));
    document.getElementById('device-notify').addEventListener('click', () => runDeviceAction({ action: 'ntfy', text: document.getElementById('device-message').value.trim() }, 'إرسال إشعار إلى الهاتف'));
    document.getElementById('device-wake').addEventListener('click', () => runDeviceAction({ action: 'wake' }, 'إرسال أمر تشغيل Wake-on-LAN'));
    document.getElementById('device-config').addEventListener('click', openDeviceConfig);
    if (status.webhooks?.length) {
      const hook = status.webhooks[0];
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'secondary-button'; button.textContent = `تشغيل: ${hook}`;
      button.addEventListener('click', () => {
        const text = window.prompt('ما النص الذي تريد إرساله مع الإجراء؟');
        if (text !== null) runDeviceAction({ action: 'webhook', name: hook, text }, `تشغيل الإجراء المحفوظ: ${hook}`);
      });
      document.getElementById('device-config').before(button);
    }
  }

  async function openDeviceConfig() {
    showDialog('إعداد ربط الأجهزة', `<p>تُحفظ المعلومات في <code>jarvis-config.json</code> محليًا. لا تشارك هذا الملف ولا ترفعه إلى GitHub.</p>
      <label class="field-label" for="config-printer">اسم الطابعة (اختياري)</label><input class="text-field" id="config-printer" maxlength="120" placeholder="اسم الطابعة في Windows">
      <label class="field-label" for="config-ha-url">عنوان Home Assistant</label><input class="text-field" id="config-ha-url" type="url" placeholder="http://homeassistant.local:8123">
      <label class="field-label" for="config-ha-token">رمز الوصول الطويل</label><input class="text-field" id="config-ha-token" type="password" autocomplete="off" placeholder="اتركه فارغًا للإبقاء على الرمز المحفوظ">
      <label class="field-label" for="config-ntfy">اسم قناة إشعارات الهاتف</label><input class="text-field" id="config-ntfy" maxlength="64" placeholder="اسم خاص غير سهل التخمين">
      <label class="field-label" for="config-mac">عنوان MAC للجهاز</label><input class="text-field" id="config-mac" maxlength="17" dir="ltr" placeholder="AA:BB:CC:DD:EE:FF">
      <label class="field-label" for="config-hook-name">اسم رابط الإجراء (اختياري)</label><input class="text-field" id="config-hook-name" maxlength="80" placeholder="مثال: مشهد المساء">
      <label class="field-label" for="config-hook-url">رابط Webhook (اختياري)</label><input class="text-field" id="config-hook-url" type="url" placeholder="https://...">
      <div id="device-config-result" class="consent-box" aria-live="polite">لن تُرسل بيانات الأجهزة إلى GitHub.</div>`, [
      { label: 'حفظ على هذا الجهاز', kind: 'primary', onClick: async () => {
        const hookName = document.getElementById('config-hook-name').value.trim();
        const hookUrl = document.getElementById('config-hook-url').value.trim();
        const homeAssistant = { url: document.getElementById('config-ha-url').value.trim(), token: document.getElementById('config-ha-token').value.trim() };
        const result = document.getElementById('device-config-result');
        try {
          const response = await fetch('/api/devices/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ printer: document.getElementById('config-printer').value.trim(), homeAssistant, ntfy: { topic: document.getElementById('config-ntfy').value.trim() }, wakeOnLan: { mac: document.getElementById('config-mac').value.trim() }, webhooks: hookName && hookUrl ? [{ name: hookName, url: hookUrl }] : undefined }) });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'لم أستطع حفظ الإعدادات.');
          result.textContent = 'حُفظت الإعدادات محليًا.';
          logAction('حفظ إعداد ربط الأجهزة');
        } catch (error) { result.textContent = error.message; }
      } },
      { label: 'إغلاق', onClick: closeDialog }
    ]);
  }

  function openWindowsSettings(uri, label) {
    logAction(`فتح إعدادات Windows: ${label}`);
    window.location.href = uri;
  }

  function openProviders() {
    showDialog('نماذج الذكاء الاصطناعي', `${card('Qwen3‑VL 2B · Ollama', 'محلي على هذا الجهاز', 'موصول للمحادثة والأسئلة بالعربية. لا يحتاج حسابًا أو مفتاح API.')}<p class="muted">أي نموذج إضافي أو خدمة خارجية لن تُفعّل إلا بعد توضيح التنزيل والخصوصية والتكلفة وموافقتك.</p>`);
  }

  function openSystem() {
    showDialog('حالة الأنظمة', `${card('واجهة جارفس', 'تعمل محليًا', 'الخلفية والأزرار التفاعلية جاهزة.')} ${card('التعرّف الصوتي', voiceEnabled ? 'استماع محلي يعمل' : 'متوقف', voiceEnabled ? 'كلمة التنبيه مفعّلة محليًا.' : 'يبدأ بعد ضغط زر الصوت وتوفر حزمة اللغة.')} ${card('مشاركة الشاشة', 'محلية وبطلبك', 'لا تبدأ إلا عند الضغط على زر المشاركة واختيار الشاشة بنفسك.')} ${card('وصف الشاشة', 'لا يوجد نموذج محلي بعد', 'لا تُرسل أي لقطة إلى خدمة خارجية.')}${card('واتساب والتحكم بالكمبيوتر', 'غير مرتبطين', 'لا توجد عمليات إرسال أو تحكم تعمل في الخلفية.')}`, [
      { label: 'معاينة الشاشة محليًا', kind: 'primary', onClick: openScreenVision },
      { label: 'إغلاق', onClick: closeDialog }
    ]);
  }

  async function createProject(prompt, kind = 'app', projectId = '') {
    showDialog('جارفس ينشئ المشروع', '<p>أرسل الوصف إلى نموذج Ollama المحلي، ثم أحفظ نسخة جديدة داخل مجلد creations/ على هذا الجهاز.</p><div class="consent-box" id="project-status">جارٍ الإنشاء…</div>');
    try {
      const response = await fetch('/api/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, kind, projectId }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر إنشاء المشروع.');
      if (!/^[a-f0-9-]{36}\.html$/i.test(String(data.url || '').replace('/creations/', ''))) throw new Error('رابط المعاينة غير صالح.');
      try { localStorage.setItem('jarvis-last-project-v1', data.projectId); } catch { /* التخزين غير متاح */ }
      showDialog('معاينة المشروع', `<p>${escapeHtml(data.title || 'مشروع جديد')}</p><iframe title="معاينة المشروع" sandbox="allow-scripts" src="${escapeHtml(data.url)}" style="width:100%;height:min(58vh,540px);border:1px solid var(--line);border-radius:14px;background:white"></iframe><div class="button-row"><a class="secondary-button" href="${escapeHtml(data.url)}" download="jarvis-project.html">تنزيل ملف المشروع</a></div><p class="muted">حُفظت نسخة جديدة في creations/. قول «غيّر اللون إلى الأزرق» لتوليد نسخة أخرى مع إبقاء هذه النسخة.</p>`, [{ label: 'إغلاق', onClick: closeDialog }]);
      logAction('إنشاء مشروع محلي ومعاينته');
      return true;
    } catch (error) {
      showDialog('تعذّر إنشاء المشروع', `<p>${escapeHtml(error.message)}</p><p class="muted">تأكد من تشغيل Ollama محليًا ومن تثبيت نموذج Jarvis المطلوب.</p>`, [{ label: 'إغلاق', onClick: closeDialog }]);
      return false;
    }
  }

  function openBrowser() {
    showDialog('فتح موقع وتجهيز نص', '<p>اكتب رابط الموقع ونصًا اختياريًا. يفتح جارفس الموقع، ثم يعرض النص لك لتنسخه وتلصقه بنفسك.</p><form id="url-form"><label class="field-label" for="target-url">عنوان الموقع</label><input class="text-field" id="target-url" type="url" required placeholder="https://chatgpt.com"><label class="field-label" for="site-text">النص الذي تريد إدخاله (اختياري)</label><textarea class="text-area" id="site-text" maxlength="4000" placeholder="اكتب النص هنا"></textarea><div class="button-row"><button class="primary-button" type="submit">فتح الموقع</button><button class="secondary-button" id="open-chatgpt" type="button">فتح شات جي بي تي</button></div></form><p class="muted">الإدخال التلقائي في المواقع يحتاج إلى ربط مساعد سطح مكتب. هذه المرحلة لا تكتب أو ترسل شيئًا داخل الموقع.</p>');
    document.getElementById('open-chatgpt').addEventListener('click', () => {
      const opened = openExternal('https://chatgpt.com');
      if (!opened) { sayToast('اسمح بفتح تبويب جديد من المتصفح.'); return; }
      logAction('فتح شات جي بي تي بعد ضغط المستخدم');
      sayToast('فُتح شات جي بي تي في تبويب جديد');
    });
    document.getElementById('url-form').addEventListener('submit', event => {
      event.preventDefault();
      const target = document.getElementById('target-url').value.trim();
      const text = document.getElementById('site-text').value.trim();
      try {
        const url = new URL(target);
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error('unsupported');
        logAction(`فتح موقع ${url.hostname}`);
        const opened = openExternal(url.toString());
        if (!opened) { sayToast('المتصفح منع فتح التبويب؛ اسمح بالنوافذ المنبثقة لهذا الموقع.'); return; }
        if (text) {
          showDialog('راجع النص قبل نسخه', `<p>فُتح <strong>${escapeHtml(url.hostname)}</strong>. انسخ النص بعد مراجعته ثم الصقه بنفسك في الموقع.</p><textarea class="text-area" id="prepared-text" readonly>${escapeHtml(text)}</textarea><div class="consent-box">لم يُكتب النص في الموقع ولم يُرسل؛ الضغط على زر النسخ سيضعه في حافظة جهازك فقط.</div>`, [
            { label: 'نسخ النص إلى الحافظة', kind: 'primary', onClick: async () => {
              try { await navigator.clipboard.writeText(text); sayToast('نُسخ النص إلى الحافظة المحلية'); }
              catch { const field = document.getElementById('prepared-text'); field.focus(); field.select(); document.execCommand('copy'); sayToast('تم تحديد النص؛ استخدم Ctrl+C للنسخ'); }
            } },
            { label: 'إغلاق', onClick: closeDialog }
          ]);
        } else {
          closeDialog();
          sayToast(`فُتح ${url.hostname} في تبويب جديد`);
        }
      } catch { sayToast('أدخل عنوانًا يبدأ بـ https:// أو http://'); }
    });
  }

  function openWorkflowDialog() {
    logAction('فتح لوحة سير العمل');
    showDialog('سير العمل', '<p>أنشئ اسمًا لسير عمل محلي. لا توجد أوامر كمبيوتر متصلة بعد، لذلك لن ينفذ إنشاء الاسم أي تغييرات على الجهاز.</p><form id="workflow-form"><label class="field-label" for="workflow-name">اسم سير العمل</label><input class="text-field" id="workflow-name" required maxlength="100" placeholder="مثال: تجهيز جلسة الدراسة"><div class="button-row"><button class="primary-button" type="submit">إنشاء محليًا</button></div></form><ul class="list" id="workflow-list"></ul>');
    renderWorkflows();
    document.getElementById('workflow-form').addEventListener('submit', event => {
      event.preventDefault();
      const name = document.getElementById('workflow-name').value.trim();
      if (!name) return;
      localWorkflows.push(name);
      saveLocalCollection('workflows', localWorkflows);
      logAction(`إنشاء سير عمل: ${name}`);
      renderWorkflows();
      document.getElementById('workflow-name').value = '';
    });
  }

  function renderWorkflows() {
    const list = document.getElementById('workflow-list');
    if (!list) return;
    list.replaceChildren();
    if (!localWorkflows.length) { const item = document.createElement('li'); item.className = 'muted'; item.textContent = 'لا توجد مسارات عمل في هذه الجلسة.'; list.append(item); return; }
    for (const name of localWorkflows) { const item = document.createElement('li'); item.textContent = name; list.append(item); }
  }

  function openFocusMode() {
    document.body.classList.toggle('focus-mode');
    const enabled = document.body.classList.contains('focus-mode');
    logAction(enabled ? 'تفعيل وضع التركيز' : 'إيقاف وضع التركيز');
    showDialog(enabled ? 'وضع التركيز مفعّل' : 'وضع التركيز متوقف', `<p>${enabled ? 'خفّفت الواجهة الإضاءات المشتتة. اضغط Focus Mode مرة أخرى لإيقافه.' : 'عادت الواجهة إلى شكلها المعتاد.'}</p>`);
  }

  function openBriefing() {
    showDialog('الملخص التنفيذي', `<p>ملخص حالة جارفس الحالية على هذا الجهاز:</p><ul class="list"><li>واجهة القيادة: محلية وتفاعلية.</li><li>المحادثة: نموذج محلي للأسئلة بالعربية.</li><li>الموقع والطقس: بعد إذن الموقع والاتصال بمصدر الطقس.</li><li>الإنترنت: عرض حالة المتصفح وفتح إعدادات شبكة ويندوز.</li><li>واتساب: إعداد مسودة ومراجعتها؛ الإرسال النهائي بضغطك داخل واتساب.</li><li>الاستماع الصوتي العربي والتحكم المباشر بالكمبيوتر: لم يكتمل ربطهما بعد.</li></ul>`);
  }

  function handleAction(action, label) {
    if (action.startsWith('section:')) return sectionDialog(action.slice(8));
    if (action.startsWith('provider:') && window.JarvisCore) return window.JarvisCore.openProviders(action.slice(9).toLowerCase().replace(/\s+/g, ''));
    if (action.startsWith('provider:')) return window.JarvisCore ? window.JarvisCore.openProviders() : openProviders();
    if (action === 'info:Location' || action === 'info:Weather') return openLocationWeather();
    if (action === 'info:Network') return openNetworkStatus();
    if (action.startsWith('info:')) return showDialog(infoTitles[action.slice(5)] || action.slice(5), `${card(infoTitles[action.slice(5)] || action.slice(5), 'غير مربوط', 'لا نعرض حالة طقس أو موقعًا أو شبكة على أنها بيانات حقيقية قبل إضافة مصدر موثوق.')}`);
    switch (action) {
      case 'tasks': return openTaskDialog();
      case 'new-task': return openTaskDialog();
      case 'calendar': return openCalendarDialog();
      case 'voice': return voiceDialog();
      case 'screen': return openScreenVision();
      case 'devices': return openDeviceControl();
      case 'whatsapp': return openWhatsApp();
      case 'search': return openSearchDialog();
      case 'feed': return openFeed();
      case 'settings': return openSettings();
      case 'providers': return window.JarvisCore ? window.JarvisCore.openProviders() : openProviders();
      case 'listen': return listenOnce();
      case 'memory': return window.JarvisCore ? window.JarvisCore.openMemory() : sectionDialog('Memory');
      case 'capabilities': return window.JarvisCore ? window.JarvisCore.openCapabilities() : sectionDialog('Agents');
      case 'system': return openSystem();
      case 'monitor': return window.JarvisCore ? window.JarvisCore.openSystemDetails() : openSystem();
      case 'browser': return openBrowser();
      case 'self-develop': return openSelfDevelopment();
      case 'workflows':
      case 'run-workflow': return openWorkflowDialog();
      case 'focus': return openFocusMode();
      case 'briefing': return openBriefing();
      case 'clock': return showDialog('الوقت المحلي', `<p>الوقت الحالي في الكويت: <strong>${escapeHtml(document.getElementById('live-time').textContent)}</strong></p><p class="muted">تُحدّث الساعة كل ثانية من ساعة الجهاز.</p>`);
      case 'profile': return showDialog('المشغّل', '<p>وضع المشغّل محلي. لا يوجد تسجيل دخول أو حساب مستخدم داخل جارفس حتى الآن.</p>');
      default: logAction(label); sayToast(`${label} — تم فتح هذا القسم`);
    }
  }

  document.getElementById('search-open')?.addEventListener('click', openSearchDialog);
  document.getElementById('dialog-close').addEventListener('click', closeDialog);
  document.getElementById('mic-stop').addEventListener('click', stopLocalMic);
  dialogLayer.addEventListener('click', event => { if (event.target === dialogLayer) closeDialog(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !dialogLayer.hidden) closeDialog(); });
  document.getElementById('fullscreen-toggle')?.addEventListener('click', toggleFullscreen);
  window.JarvisHost = {
    localTasks, localEvents, localWorkflows,
    saveLocalCollection, openExternal, sayToast, logAction, handleAction, escapeHtml, showDialog, closeDialog, card,
    weatherDescription, refreshCounts, toggleFullscreen, setMicMessage, openDeviceControl, runDeviceAction, createProject,
    speak: text => {
      const arabicCount = (String(text).match(/[\u0600-\u06FF]/g) || []).length;
      const englishCount = (String(text).match(/[A-Za-z]/g) || []).length;
      speakJarvis(text, englishCount > arabicCount ? 'en-US' : 'ar-SA');
    },
    stopMic: stopLocalMic
  };
  bindActions();
  refreshCounts();
  setInterval(refreshCounts, 2000);
  updateClock();
  setInterval(updateClock, 1000);
})();

