/**
 * 우리 학교 실시간 포토월 & 방명록 프론트엔드 스크립트
 * - 눈 내리는 화이트 크리스마스 배경
 * - 부유 물리 엔진 & 마우스 호버/드래그
 * - 동그라미 / 네모 / 세모 도형 마스킹
 * - 카메라 즉석 촬영 & 3초 동영상 녹화
 * - 구름 느낌 펑! 소멸 파티클 & 오디오
 * - 오래된 카드 자동 삭제 & 로컬 서버 동기화
 */

(function () {
  'use strict';

  // ============================================================
  // 1. 상태 관리 (State)
  // ============================================================
  const state = {
    // 환경 설정 (시간 만료 제거, 최대 20개 카드 유지)
    maxCards: 20,      // 화면 최대 카드 수 (20개 초과 시 가장 오래된 카드부터 소멸)
    snowSpeed: 'normal',
    soundEnabled: true,
    
    // 통계
    visitors: 427,
    postsCount: 183,
    
    // 현재 화면에 떠 있는 활성 카드 리스트
    activeCards: [],
    
    // 로컬 서버에서 불러온 전체 포스트 캐시 (중복 스폰 방지)
    knownPostIds: new Set(),
    
    // 업로드 모달 상태
    activeMediaTab: 'camera', // 'camera' | 'none'
    capturedMedia: null,     // { type: 'image' | 'video' | 'none', data: base64 }
    selectedShape: 'circle', // 'circle' | 'square' | 'triangle'
    
    // 웹캠 스트림 & 미디어 레코더
    cameraStream: null,
    mediaRecorder: null,
    recordedChunks: []
  };

  // ============================================================
  // 2. DOM 요소 캐싱
  // ============================================================
  const stage = document.getElementById('photowallStage');
  const snowCanvas = document.getElementById('snowCanvas');
  const particleCanvas = document.getElementById('particleCanvas');
  
  // 통계
  const visitorCountDisplay = document.getElementById('visitorCountDisplay');
  const postsCountDisplay = document.getElementById('postsCountDisplay');
  const visitorCountDisplayMobile = document.getElementById('visitorCountDisplayMobile');
  const postsCountDisplayMobile = document.getElementById('postsCountDisplayMobile');
  const activeCardCountDisplay = document.getElementById('activeCardCountDisplay');
  
  // 모달 버튼들
  const openUploadModalBtn = document.getElementById('openUploadModalBtn');
  const closeUploadModalBtn = document.getElementById('closeUploadModalBtn');
  const uploadModal = document.getElementById('uploadModal');
  const uploadForm = document.getElementById('uploadForm');
  
  // 입력 필드들
  const inputGrade = document.getElementById('inputGrade');
  const inputClassNum = document.getElementById('inputClassNum');
  const inputStudentNum = document.getElementById('inputStudentNum');
  const inputName = document.getElementById('inputName');
  const inputMessage = document.getElementById('inputMessage');
  const charCount = document.getElementById('charCount');
  
  // 탭 버튼들
  const tabCameraBtn = document.getElementById('tabCameraBtn');
  const tabNoneBtn = document.getElementById('tabNoneBtn');
  const cameraViewContainer = document.getElementById('cameraViewContainer');
  const noneViewContainer = document.getElementById('noneViewContainer');
  
  // 카메라 관련
  const webcamVideo = document.getElementById('webcamVideo');
  const cameraCaptureCanvas = document.getElementById('cameraCaptureCanvas');
  const snapPhotoBtn = document.getElementById('snapPhotoBtn');
  const recordVideoBtn = document.getElementById('recordVideoBtn');
  const recordCountdownOverlay = document.getElementById('recordCountdownOverlay');
  const recordCountdownText = document.getElementById('recordCountdownText');
  const recordProgressBar = document.getElementById('recordProgressBar');
  const startCameraBtn = document.getElementById('startCameraBtn');
  const cameraPlaceholder = document.getElementById('cameraPlaceholder');
  
  // 미리보기 및 도형 선택
  const mediaPreviewArea = document.getElementById('mediaPreviewArea');
  const previewImage = document.getElementById('previewImage');
  const previewVideo = document.getElementById('previewVideo');
  const resetMediaBtn = document.getElementById('resetMediaBtn');
  const shapeSelectorBtns = document.querySelectorAll('.shape-selector-btn');
  
  // 유틸리티 버튼들
  const soundToggleBtn = document.getElementById('soundToggleBtn');
  const soundIcon = document.getElementById('soundIcon');
  const fullscreenBtn = document.getElementById('fullscreenBtn');
  const archiveBtn = document.getElementById('archiveBtn');
  const closeArchiveModalBtn = document.getElementById('closeArchiveModalBtn');
  const archiveModal = document.getElementById('archiveModal');
  const archiveList = document.getElementById('archiveList');
  const qrBtn = document.getElementById('qrBtn');
  const qrFixedCard = document.getElementById('qrFixedCard');
  const qrCodeContainer = document.getElementById('qrCodeContainer');
  const settingsBtn = document.getElementById('settingsBtn');
  const closeSettingsModalBtn = document.getElementById('closeSettingsModalBtn');
  const settingsModal = document.getElementById('settingsModal');
  const settingMaxCards = document.getElementById('settingMaxCards');
  const settingSnowSpeed = document.getElementById('settingSnowSpeed');

  // ============================================================
  // 3. Web Audio API 효과음 (무음/유음 내장 합성기)
  // ============================================================
  let audioCtx = null;
  function getAudioContext() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) audioCtx = new AudioContextClass();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  // 구름 퐁! 소멸 사운드
  function playPuffSound() {
    if (!state.soundEnabled) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      osc.type = 'sine';
      const now = ctx.currentTime;
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.18);
      
      gain.gain.setValueAtTime(0.4, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
      
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    } catch (e) {}
  }

  // 카메라 찰칵 사운드
  function playSnapSound() {
    if (!state.soundEnabled) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const bufferSize = ctx.sampleRate * 0.08;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.6, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.08);
      noise.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
    } catch (e) {}
  }

  // 카드 띄우기 성공 챠임
  function playSuccessSound() {
    if (!state.soundEnabled) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6 (크리스마스 종소리 느낌)
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const start = ctx.currentTime + i * 0.08;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.25, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.45);
      });
    } catch (e) {}
  }

  // ============================================================
  // 4. 눈 내리는 배경 캔버스 (밤하늘에 포근하게 내리는 함박눈)
  // ============================================================
  let snowCtx = snowCanvas.getContext('2d');
  let snowflakes = [];

  function initSnow() {
    snowCanvas.width = window.innerWidth;
    snowCanvas.height = window.innerHeight;
    const count = state.snowSpeed === 'light' ? 75 : state.snowSpeed === 'heavy' ? 220 : 140;
    snowflakes = [];
    for (let i = 0; i < count; i++) {
      const depth = Math.random();
      let r, vy, vx, alpha, blur;

      if (depth < 0.6) {
        // 원경 눈송이 (작고 은은하게)
        r = Math.random() * 1.5 + 0.8;
        vy = Math.random() * 0.6 + 0.35;
        vx = (Math.random() - 0.5) * 0.4;
        alpha = Math.random() * 0.4 + 0.35;
        blur = 1.5;
      } else if (depth < 0.9) {
        // 중경 눈송이 (보통 크기)
        r = Math.random() * 2.2 + 1.8;
        vy = Math.random() * 0.9 + 0.6;
        vx = (Math.random() - 0.5) * 0.5;
        alpha = Math.random() * 0.4 + 0.55;
        blur = 3.5;
      } else {
        // 근경 함박눈 (크고 포근한 눈꽃)
        r = Math.random() * 3.5 + 3.2;
        vy = Math.random() * 1.3 + 0.9;
        vx = (Math.random() - 0.5) * 0.7;
        alpha = Math.random() * 0.3 + 0.7;
        blur = 7;
      }

      snowflakes.push({
        x: Math.random() * snowCanvas.width,
        y: Math.random() * snowCanvas.height,
        r,
        vy,
        vx,
        swing: Math.random() * Math.PI * 2,
        swingSpeed: Math.random() * 0.02 + 0.008,
        alpha,
        blur
      });
    }
  }

  function renderSnow() {
    snowCtx.clearRect(0, 0, snowCanvas.width, snowCanvas.height);
    for (let f of snowflakes) {
      f.swing += f.swingSpeed;
      f.y += f.vy;
      f.x += f.vx + Math.sin(f.swing) * 0.45;

      if (f.y > snowCanvas.height) {
        f.y = -10;
        f.x = Math.random() * snowCanvas.width;
      }
      if (f.x > snowCanvas.width) f.x = 0;
      if (f.x < 0) f.x = snowCanvas.width;

      // 밤하늘에서 반짝이는 하얀 눈송이
      snowCtx.beginPath();
      snowCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      snowCtx.fillStyle = `rgba(255, 255, 255, ${f.alpha})`;
      snowCtx.shadowColor = 'rgba(255, 255, 255, 0.9)';
      snowCtx.shadowBlur = f.blur;
      snowCtx.fill();
    }
    snowCtx.shadowBlur = 0;
    requestAnimationFrame(renderSnow);
  }

  // ============================================================
  // 5. 구름 펑! 소멸 파티클 시스템
  // ============================================================
  let partCtx = particleCanvas.getContext('2d');
  let puffParticles = [];

  function initParticleCanvas() {
    particleCanvas.width = window.innerWidth;
    particleCanvas.height = window.innerHeight;
  }

  function spawnCloudPuff(centerX, centerY) {
    playPuffSound();
    const count = 32; // 구름 거품 파티클 수
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 6.5 + 2.0;
      puffParticles.push({
        x: centerX + (Math.random() - 0.5) * 40,
        y: centerY + (Math.random() - 0.5) * 40,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.8,
        r: Math.random() * 22 + 14, // 몽실몽실한 큰 크기
        alpha: 0.95,
        decay: Math.random() * 0.035 + 0.02,
        color: ['#ffffff', '#f1f5f9', '#ffe4e6', '#e0f2fe'][Math.floor(Math.random() * 4)]
      });
    }
  }

  function renderPuffParticles() {
    partCtx.clearRect(0, 0, particleCanvas.width, particleCanvas.height);
    for (let i = puffParticles.length - 1; i >= 0; i--) {
      let p = puffParticles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.92; // 감속
      p.vy *= 0.92;
      p.r *= 0.96; // 서서히 줄어듦
      p.alpha -= p.decay;

      if (p.alpha <= 0 || p.r <= 1) {
        puffParticles.splice(i, 1);
        continue;
      }

      partCtx.save();
      partCtx.beginPath();
      partCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      partCtx.fillStyle = p.color;
      partCtx.globalAlpha = p.alpha;
      partCtx.shadowColor = 'rgba(230, 57, 70, 0.2)';
      partCtx.shadowBlur = 8;
      partCtx.fill();
      partCtx.restore();
    }
    requestAnimationFrame(renderPuffParticles);
  }

  // ============================================================
  // 6. 카드 부유 물리 엔진 (Physics Simulation)
  // ============================================================
  function createCardElement(post) {
    const card = document.createElement('div');
    card.className = 'floating-card pointer-events-auto';
    card.id = `card-${post.id}`;

    // 카드 색상 선택 매핑 (심플하게 카드 색상만 선택 반영)
    const colorMap = {
      white: {
        themeClass: 'card-theme-white',
        pin: '#94a3b8',
        badge: 'bg-slate-100 text-slate-700 border-slate-200',
        name: '화이트'
      },
      yellow: {
        themeClass: 'card-theme-yellow',
        pin: '#f59e0b',
        badge: 'bg-amber-100 text-amber-800 border-amber-300',
        name: '옐로우'
      },
      pink: {
        themeClass: 'card-theme-pink',
        pin: '#f43f5e',
        badge: 'bg-rose-100 text-rose-800 border-rose-300',
        name: '핑크'
      },
      sky: {
        themeClass: 'card-theme-sky',
        pin: '#0284c7',
        badge: 'bg-sky-100 text-sky-800 border-sky-300',
        name: '하늘'
      },
      green: {
        themeClass: 'card-theme-green',
        pin: '#16a34a',
        badge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
        name: '그린'
      }
    };

    // 이전 버전 호환 처리
    let key = post.colorTheme || 'white';
    if (key === 'christmas-red') key = 'pink';
    else if (key === 'holly-green') key = 'green';
    else if (key === 'mint-sky') key = 'sky';
    else if (key === 'warm-gold') key = 'yellow';
    if (!colorMap[key]) key = 'white';

    const colorCfg = colorMap[key];
    card.classList.add(colorCfg.themeClass);

    // 미디어 렌더링 (사진/영상이 없으면 눈 이모지 등 장식 없이 멘트와 학번이름만 깔끔하게 노출)
    let mediaHtml = '';
    const hasMedia = (post.mediaType === 'image' || post.mediaType === 'video') && post.mediaUrl;
    const shapeClass = post.shape === 'square' ? 'shape-square' : post.shape === 'triangle' ? 'shape-triangle' : 'shape-circle';
    
    if (post.mediaType === 'image' && post.mediaUrl) {
      mediaHtml = `
        <div class="shape-media-wrapper">
          <img src="${post.mediaUrl}" class="${shapeClass}" alt="포토">
        </div>
      `;
    } else if (post.mediaType === 'video' && post.mediaUrl) {
      mediaHtml = `
        <div class="shape-media-wrapper">
          <video src="${post.mediaUrl}" autoplay loop muted playsinline class="${shapeClass} card-video"></video>
        </div>
      `;
    }

    card.innerHTML = `
      <div class="card-pin" style="background: ${colorCfg.pin};"></div>
      <div class="flex items-center justify-between mt-1 mb-2">
        <span class="student-badge">
          <span>🎓</span>
          <span>${escapeHtml(post.studentId)} ${escapeHtml(post.name)}</span>
        </span>
        <span class="text-[10px] font-bold px-2 py-0.5 rounded-full border ${colorCfg.badge}">
          ${colorCfg.name}
        </span>
      </div>

      ${mediaHtml}

      <p class="card-message-text ${hasMedia ? 'small' : 'large'}">
        "${escapeHtml(post.message)}"
      </p>
    `;

    return card;
  }

  function spawnCard(post) {
    // 이미 존재하는 카드면 패스
    if (document.getElementById(`card-${post.id}`)) return;

    // 핵심 요구사항: "카드 20개 이상 채워지면 가장 쓴지 오래된 카드 없어지게"
    while (state.activeCards.length >= state.maxCards) {
      const oldestCard = state.activeCards[0];
      removeCard(oldestCard, true);
    }

    const cardEl = createCardElement(post);
    stage.appendChild(cardEl);

    // 랜덤 위치 및 물리 속도 할당 (사진 유무에 따른 카드 높이 최적화)
    const hasMedia = (post.mediaType === 'image' || post.mediaType === 'video') && post.mediaUrl;
    const cardW = 270;
    const cardH = hasMedia ? 340 : 160;
    const paddingX = window.innerWidth - cardW - 30;
    const paddingY = window.innerHeight - cardH - 30;
    const startX = Math.max(30, Math.random() * paddingX);
    const startY = Math.max(90, Math.random() * paddingY); // 상단 헤더 아래

    // 카드 이동 속도를 기존(0.9) 대비 1/4 수준으로 대폭 낮춤 (아주 천천히 움직이게)
    const minSpeed = 0.08;
    const maxSpeed = 0.18;
    let vx = (Math.random() - 0.5) * maxSpeed * 2;
    if (Math.abs(vx) < minSpeed) vx = Math.sign(vx || 1) * minSpeed;
    let vy = (Math.random() - 0.5) * maxSpeed * 2;
    if (Math.abs(vy) < minSpeed) vy = Math.sign(vy || 1) * minSpeed;

    const cardObj = {
      id: post.id,
      el: cardEl,
      x: startX,
      y: startY,
      vx: vx,
      vy: vy,
      width: cardW,
      height: cardH,
      startTime: Date.now(),
      isHovered: false,
      isDragging: false,
      dragOffsetX: 0,
      dragOffsetY: 0,
      swayOffset: Math.random() * 100
    };

    // 이벤트 리스너 (호버 시 정지 & 드래그)
    cardEl.addEventListener('mouseenter', () => cardObj.isHovered = true);
    cardEl.addEventListener('mouseleave', () => cardObj.isHovered = false);

    // 드래그 앤 드롭
    cardEl.addEventListener('mousedown', (e) => startDrag(cardObj, e.clientX, e.clientY));
    cardEl.addEventListener('touchstart', (e) => {
      if (e.touches.length > 0) {
        startDrag(cardObj, e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });

    state.activeCards.push(cardObj);
    updateActiveCountDisplay();
    playSuccessSound();
  }

  function startDrag(cardObj, clientX, clientY) {
    cardObj.isDragging = true;
    cardObj.dragOffsetX = clientX - cardObj.x;
    cardObj.dragOffsetY = clientY - cardObj.y;
    cardObj.el.classList.add('dragging');

    function onMouseMove(e) {
      if (!cardObj.isDragging) return;
      cardObj.x = e.clientX - cardObj.dragOffsetX;
      cardObj.y = e.clientY - cardObj.dragOffsetY;
    }
    function onTouchMove(e) {
      if (!cardObj.isDragging || e.touches.length === 0) return;
      cardObj.x = e.touches[0].clientX - cardObj.dragOffsetX;
      cardObj.y = e.touches[0].clientY - cardObj.dragOffsetY;
    }
    function onMouseUp() {
      cardObj.isDragging = false;
      cardObj.el.classList.remove('dragging');
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onMouseUp);
    }

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onMouseUp);
  }

  // 카드 제거 ("구름 느낌 펑! 사라지게")
  function removeCard(cardObj, withPuff = true) {
    const idx = state.activeCards.indexOf(cardObj);
    if (idx !== -1) {
      state.activeCards.splice(idx, 1);
    }
    updateActiveCountDisplay();

    if (withPuff && cardObj.el) {
      const rect = cardObj.el.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      
      cardObj.el.classList.add('cloud-puff-out');
      spawnCloudPuff(centerX, centerY);

      setTimeout(() => {
        if (cardObj.el && cardObj.el.parentNode) {
          cardObj.el.parentNode.removeChild(cardObj.el);
        }
      }, 450);
    } else if (cardObj.el && cardObj.el.parentNode) {
      cardObj.el.parentNode.removeChild(cardObj.el);
    }
  }

  function updateActiveCountDisplay() {
    if (activeCardCountDisplay) {
      activeCardCountDisplay.textContent = `${state.activeCards.length}개`;
    }
  }

  // 물리 시뮬레이션 루프
  function runPhysicsLoop() {
    const now = Date.now();
    const maxX = window.innerWidth;
    const maxY = window.innerHeight;
    const headerH = 75;

    for (let i = state.activeCards.length - 1; i >= 0; i--) {
      const c = state.activeCards[i];

      // 호버 또는 드래그 중이 아니면 천천히 이동 (체류 시간 제한 없이 영구 부유)
      if (!c.isHovered && !c.isDragging) {
        c.x += c.vx;
        // 밤하늘 공기에 부드럽게 둥실 떠다니는 상하 물결 효과
        c.y += c.vy + Math.sin(now * 0.0012 + (c.swayOffset || 0)) * 0.06;

        // 벽 충돌 반사
        if (c.x <= 15) {
          c.x = 15;
          c.vx = Math.abs(c.vx);
        } else if (c.x + c.width >= maxX - 15) {
          c.x = maxX - c.width - 15;
          c.vx = -Math.abs(c.vx);
        }

        if (c.y <= headerH + 10) {
          c.y = headerH + 10;
          c.vy = Math.abs(c.vy);
        } else if (c.y + c.height >= maxY - 15) {
          c.y = maxY - c.height - 15;
          c.vy = -Math.abs(c.vy);
        }
      }

      // 화면 렌더링 반영
      c.el.style.transform = `translate3d(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px, 0)`;
    }

    requestAnimationFrame(runPhysicsLoop);
  }

  // ============================================================
  // 7. 카메라 & 3초 동영상 촬영 (핵심 인터랙션)
  // 찍기 버튼 -> 미리보기 카메라 -> 글씨
  // ============================================================
  async function startCamera() {
    try {
      if (state.cameraStream) {
        stopCamera();
      }
      state.cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
      webcamVideo.srcObject = state.cameraStream;
      webcamVideo.play();
      cameraPlaceholder.classList.add('hidden');
    } catch (err) {
      console.warn('카메라 접근 불가:', err);
      cameraPlaceholder.classList.remove('hidden');
    }
  }

  function stopCamera() {
    if (state.cameraStream) {
      state.cameraStream.getTracks().forEach(t => t.stop());
      state.cameraStream = null;
    }
    webcamVideo.srcObject = null;
  }

  // 영상 녹화 시 미리보기(거울 반전)와 동일한 결과물이 나오도록, 매 프레임 반전해서 그린 캔버스의 스트림을 반환
  function createMirroredCanvasStream(videoEl) {
    const w = videoEl.videoWidth || 640;
    const h = videoEl.videoHeight || 480;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    let running = true;
    function draw() {
      if (!running) return;
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(videoEl, 0, 0, w, h);
      ctx.restore();
      requestAnimationFrame(draw);
    }
    draw();

    return {
      stream: canvas.captureStream(30),
      stop() { running = false; }
    };
  }

  // 사진 찍기 액션 (찰칵)
  snapPhotoBtn.addEventListener('click', () => {
    if (!state.cameraStream) {
      alert('카메라가 켜져 있지 않습니다.');
      return;
    }
    playSnapSound();

    cameraCaptureCanvas.width = webcamVideo.videoWidth || 640;
    cameraCaptureCanvas.height = webcamVideo.videoHeight || 480;
    const ctx = cameraCaptureCanvas.getContext('2d');
    // 미리보기가 거울처럼 좌우반전되어 보이므로, 찍힌 결과물도 미리보기와 똑같이 반전해서 저장
    ctx.save();
    ctx.translate(cameraCaptureCanvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(webcamVideo, 0, 0, cameraCaptureCanvas.width, cameraCaptureCanvas.height);
    ctx.restore();

    const dataUrl = cameraCaptureCanvas.toDataURL('image/jpeg', 0.85);
    setCapturedMedia('image', dataUrl);
  });

  // 3초 동영상 녹화 액션
  recordVideoBtn.addEventListener('click', () => {
    if (!state.cameraStream) {
      alert('카메라가 켜져 있지 않습니다.');
      return;
    }

    // 3초 카운트다운 시작
    recordCountdownOverlay.classList.remove('hidden');
    recordProgressBar.style.width = '0%';
    recordVideoBtn.disabled = true;
    snapPhotoBtn.disabled = true;

    state.recordedChunks = [];
    let mimeType = 'video/webm';
    if (!MediaRecorder.isTypeSupported('video/webm')) {
      mimeType = 'video/mp4';
    }

    // 미리보기와 동일하게 좌우반전된 영상이 저장되도록, 캔버스에 매 프레임 반전해서 그린 뒤 그 스트림을 녹화
    const mirrored = createMirroredCanvasStream(webcamVideo);
    // Firestore 1MB 제한에 안전하게 들어가도록 비트레이트를 낮게 고정 (3초 기준 평균 300KB대)
    const recorderOptions = { mimeType, videoBitsPerSecond: 700000 };

    try {
      state.mediaRecorder = new MediaRecorder(mirrored.stream, recorderOptions);
    } catch (e) {
      state.mediaRecorder = new MediaRecorder(mirrored.stream);
    }

    state.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) state.recordedChunks.push(e.data);
    };

    state.mediaRecorder.onstop = () => {
      mirrored.stop();
      const blob = new Blob(state.recordedChunks, { type: mimeType });
      const reader = new FileReader();
      reader.onloadend = () => {
        setCapturedMedia('video', reader.result);
        recordCountdownOverlay.classList.add('hidden');
        recordVideoBtn.disabled = false;
        snapPhotoBtn.disabled = false;
      };
      reader.readAsDataURL(blob);
    };

    state.mediaRecorder.start();

    // 3초 카운트다운 게이지
    let timeLeft = 3;
    recordCountdownText.textContent = timeLeft;
    recordProgressBar.style.width = '100%';

    const timer = setInterval(() => {
      timeLeft--;
      if (timeLeft > 0) {
        recordCountdownText.textContent = timeLeft;
      } else {
        clearInterval(timer);
        recordCountdownText.textContent = '완료!';
        if (state.mediaRecorder && state.mediaRecorder.state === 'recording') {
          state.mediaRecorder.stop();
        }
      }
    }, 1000);
  });

  // 미디어 설정 함수 (공통)
  function setCapturedMedia(type, dataUrl) {
    state.capturedMedia = { type, data: dataUrl };
    mediaPreviewArea.classList.remove('hidden');

    if (type === 'image') {
      previewImage.src = dataUrl;
      previewImage.classList.remove('hidden');
      previewVideo.classList.add('hidden');
      previewVideo.pause();
    } else if (type === 'video') {
      previewVideo.src = dataUrl;
      previewVideo.classList.remove('hidden');
      previewImage.classList.add('hidden');
      previewVideo.play();
    }
    applyShapeToPreview(state.selectedShape);
  }

  // 다시 찍기 리셋
  resetMediaBtn.addEventListener('click', () => {
    state.capturedMedia = null;
    previewImage.src = '';
    previewVideo.src = '';
    mediaPreviewArea.classList.add('hidden');
  });

  // ============================================================
  // 8. 동그라미 네모 세모 선택창 (핵심 요구사항)
  // ============================================================
  shapeSelectorBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      shapeSelectorBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const shape = btn.dataset.shape;
      state.selectedShape = shape;
      applyShapeToPreview(shape);
    });
  });

  function applyShapeToPreview(shape) {
    const targets = [previewImage, previewVideo];
    targets.forEach(el => {
      el.classList.remove('shape-circle', 'shape-square', 'shape-triangle');
      if (shape === 'square') {
        el.classList.add('shape-square');
      } else if (shape === 'triangle') {
        el.classList.add('shape-triangle');
      } else {
        el.classList.add('shape-circle');
      }
    });
  }

  // ============================================================
  // 9. 탭 전환 (카메라 즉석 촬영 / 글만 올리기)
  // ============================================================
  tabCameraBtn.addEventListener('click', () => {
    state.activeMediaTab = 'camera';
    tabCameraBtn.className = 'flex-1 py-2 rounded-lg bg-white shadow-sm text-slate-800 transition-all flex items-center justify-center gap-1.5 font-bold text-xs';
    tabNoneBtn.className = 'flex-1 py-2 rounded-lg text-slate-600 hover:text-slate-800 transition-all flex items-center justify-center gap-1.5 font-bold text-xs';
    cameraViewContainer.classList.remove('hidden');
    noneViewContainer.classList.add('hidden');
    startCamera();
  });

  tabNoneBtn.addEventListener('click', () => {
    state.activeMediaTab = 'none';
    tabNoneBtn.className = 'flex-1 py-2 rounded-lg bg-white shadow-sm text-slate-800 transition-all flex items-center justify-center gap-1.5 font-bold text-xs';
    tabCameraBtn.className = 'flex-1 py-2 rounded-lg text-slate-600 hover:text-slate-800 transition-all flex items-center justify-center gap-1.5 font-bold text-xs';
    noneViewContainer.classList.remove('hidden');
    cameraViewContainer.classList.add('hidden');
    mediaPreviewArea.classList.add('hidden');
    state.capturedMedia = null;
    stopCamera();
  });

  startCameraBtn.addEventListener('click', startCamera);

  // 글자 수 카운터
  inputMessage.addEventListener('input', () => {
    charCount.textContent = inputMessage.value.length;
  });

  // ============================================================
  // 10. 업로드 모달 열기/닫기
  // ============================================================
  // 학년(1~3) / 반(1~10) / 번호(1~30) 드롭다운 옵션 채우기
  function populateClassAndNumberOptions() {
    for (let i = 1; i <= 3; i++) {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = `${i}학년`;
      inputGrade.appendChild(opt);
    }
    for (let i = 1; i <= 10; i++) {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = `${i}반`;
      inputClassNum.appendChild(opt);
    }
    for (let i = 1; i <= 30; i++) {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = `${i}번`;
      inputStudentNum.appendChild(opt);
    }
  }

  // 모달을 열 때마다 이전에 입력했던 내용을 전부 초기 상태로 되돌림
  function resetUploadForm() {
    inputGrade.value = '';
    inputClassNum.value = '';
    inputStudentNum.value = '';
    inputName.value = '';
    inputMessage.value = '';
    charCount.textContent = '0';

    state.capturedMedia = null;
    previewImage.src = '';
    previewVideo.src = '';
    mediaPreviewArea.classList.add('hidden');

    state.selectedShape = 'circle';
    shapeSelectorBtns.forEach(b => b.classList.remove('active'));
    const circleBtn = Array.from(shapeSelectorBtns).find(b => b.dataset.shape === 'circle');
    if (circleBtn) circleBtn.classList.add('active');
    applyShapeToPreview('circle');

    const defaultColorRadio = document.querySelector('input[name="colorTheme"][value="white"]');
    if (defaultColorRadio) defaultColorRadio.checked = true;

    state.activeMediaTab = 'camera';
    tabCameraBtn.className = 'flex-1 py-2 rounded-lg bg-white shadow-sm text-slate-800 transition-all flex items-center justify-center gap-1.5 font-bold text-xs';
    tabNoneBtn.className = 'flex-1 py-2 rounded-lg text-slate-600 hover:text-slate-800 transition-all flex items-center justify-center gap-1.5 font-bold text-xs';
    cameraViewContainer.classList.remove('hidden');
    noneViewContainer.classList.add('hidden');
  }

  openUploadModalBtn.addEventListener('click', () => {
    resetUploadForm();
    uploadModal.classList.remove('hidden');
    if (state.activeMediaTab === 'camera') {
      startCamera();
    }
  });

  function closeUploadModal() {
    uploadModal.classList.add('hidden');
    stopCamera();
  }
  closeUploadModalBtn.addEventListener('click', closeUploadModal);

  // ============================================================
  // 11. 방명록 제출 & 로컬 서버 저장
  // ============================================================
  uploadForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const grade = inputGrade.value;
    const classNum = inputClassNum.value;
    const studentNum = inputStudentNum.value;
    const name = inputName.value.trim();
    const message = inputMessage.value.trim();
    const colorThemeRadio = document.querySelector('input[name="colorTheme"]:checked');
    const colorTheme = colorThemeRadio ? colorThemeRadio.value : 'white';

    if (!grade || !classNum || !studentNum || !name) {
      alert('익명 작성이 불가합니다. 학년, 반, 번호, 이름을 반드시 선택/작성해주세요!');
      return;
    }
    const studentId = `${grade}학년 ${classNum}반 ${studentNum}번`;
    if (!message) {
      alert('축제 한마디를 입력해주세요!');
      return;
    }

    let mediaType = state.capturedMedia ? state.capturedMedia.type : 'none';
    let mediaData = state.capturedMedia ? state.capturedMedia.data : null;

    // Firestore 문서 1개 최대 1MB 제한 - 넘으면 미디어 없이 글만 저장
    if (mediaData && mediaData.length > MAX_MEDIA_DATA_URL_LENGTH) {
      alert(mediaType === 'video'
        ? '영상 용량이 너무 커서 저장할 수 없어요. 글만 먼저 올라갑니다!'
        : '사진 용량이 너무 커서 저장할 수 없어요. 글만 먼저 올라갑니다!');
      mediaType = 'none';
      mediaData = null;
    }

    const submitBtn = document.getElementById('submitPostBtn');
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<span>⏳</span><span>하늘로 올리는 중...</span>`;

    try {
      const docRef = await db.collection('posts').add({
        studentId,
        name,
        message,
        shape: state.selectedShape,
        colorTheme,
        mediaType,
        mediaUrl: mediaData,
        clientTime: Date.now(),
        createdAtText: new Date().toLocaleString('ko-KR')
      });

      await db.collection('meta').doc('stats').update({
        postsCount: firebase.firestore.FieldValue.increment(1)
      });

      const newPost = {
        id: docRef.id,
        studentId,
        name,
        message,
        shape: state.selectedShape,
        colorTheme,
        mediaType,
        mediaUrl: mediaData,
        createdAt: new Date().toLocaleString('ko-KR')
      };

      // 성공 시 폼 초기화 및 닫기
      inputMessage.value = '';
      charCount.textContent = '0';
      resetMediaBtn.click();
      closeUploadModal();

      // 화면에 카드 스폰
      state.knownPostIds.add(newPost.id);
      spawnCard(newPost);
      fetchStats();
    } catch (err) {
      console.error('업로드 실패:', err);
      // Firestore 통신 오류 시에도 로컬 즉시 띄우기 (오프라인 지원)
      const offlinePost = {
        id: 'local-' + Date.now(),
        studentId,
        name,
        message,
        shape: state.selectedShape,
        colorTheme,
        mediaType,
        mediaUrl: mediaData,
        createdAt: new Date().toLocaleString()
      };
      state.knownPostIds.add(offlinePost.id);
      spawnCard(offlinePost);
      closeUploadModal();
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<span>🚀</span><span>대형 화면으로 띄우기!</span>`;
    }
  });

  // ============================================================
  // 12. 통계 및 Firestore 실시간 동기화
  // ============================================================
  const MAX_MEDIA_DATA_URL_LENGTH = 900000; // Firestore 문서 1MB 제한 대비 안전 마진

  function docToPost(doc) {
    const d = doc.data();
    return {
      id: doc.id,
      studentId: d.studentId,
      name: d.name,
      message: d.message,
      shape: d.shape,
      mediaType: d.mediaType,
      mediaUrl: d.mediaUrl,
      colorTheme: d.colorTheme,
      createdAt: d.createdAtText
    };
  }

  // 통계 문서가 없으면 최초 1회 시드값(방문객 427, 방명록 183)으로 생성
  async function ensureStatsSeed() {
    try {
      const ref = db.collection('meta').doc('stats');
      const snap = await ref.get();
      if (!snap.exists) {
        await ref.set({ visitors: 427, postsCount: 183 });
      }
    } catch (e) {
      console.error('통계 초기화 실패:', e);
    }
  }

  async function fetchStats() {
    try {
      const snap = await db.collection('meta').doc('stats').get();
      if (snap.exists) {
        const data = snap.data();
        state.visitors = data.visitors;
        state.postsCount = data.postsCount;
        updateStatsDisplay();
      }
    } catch (e) {}
  }

  function updateStatsDisplay() {
    if (visitorCountDisplay) visitorCountDisplay.textContent = `${state.visitors}명`;
    if (postsCountDisplay) postsCountDisplay.textContent = `${state.postsCount}개`;
    if (visitorCountDisplayMobile) visitorCountDisplayMobile.textContent = `${state.visitors}명`;
    if (postsCountDisplayMobile) postsCountDisplayMobile.textContent = `${state.postsCount}개`;
  }

  async function registerVisit() {
    if (!sessionStorage.getItem('visited')) {
      try {
        await db.collection('meta').doc('stats').update({
          visitors: firebase.firestore.FieldValue.increment(1)
        });
        sessionStorage.setItem('visited', '1');
      } catch (e) {}
    }
    fetchStats();
  }

  // Firestore 실시간 구독 (대형 화면 자동 갱신 - 폴링 없이 즉시 반영)
  function subscribeToPosts() {
    db.collection('posts').orderBy('clientTime', 'asc').onSnapshot((snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const p = docToPost(change.doc);
          if (!state.knownPostIds.has(p.id)) {
            state.knownPostIds.add(p.id);
            spawnCard(p);
          }
        }
      });
    }, (err) => console.error('Firestore 구독 오류:', err));
  }

  // ============================================================
  // 13. 추억 보관함 모달
  // ============================================================
  archiveBtn.addEventListener('click', async () => {
    archiveModal.classList.remove('hidden');
    archiveList.innerHTML = `<div class="text-center py-8 text-slate-400">불러오는 중...</div>`;
    try {
      const snapshot = await db.collection('posts').orderBy('clientTime', 'asc').get();
      const posts = snapshot.docs.map(docToPost);
      if (posts.length === 0) {
        archiveList.innerHTML = `<div class="text-center py-8 text-slate-400">아직 작성된 방명록이 없습니다.</div>`;
      } else {
        archiveList.innerHTML = posts.slice().reverse().map(p => {
          const shapeClass = p.shape === 'square' ? 'shape-square' : p.shape === 'triangle' ? 'shape-triangle' : 'shape-circle';
          let mediaEl = '';
          if (p.mediaType === 'image' && p.mediaUrl) {
            mediaEl = `<img src="${p.mediaUrl}" class="w-14 h-14 ${shapeClass} object-cover flex-shrink-0" alt="포토">`;
          } else if (p.mediaType === 'video' && p.mediaUrl) {
            mediaEl = `<video src="${p.mediaUrl}" autoplay loop muted playsinline class="w-14 h-14 ${shapeClass} object-cover flex-shrink-0"></video>`;
          }
          return `
            <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center gap-3">
              ${mediaEl}
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-2 mb-0.5">
                  <span class="student-badge text-[11px]">${escapeHtml(p.studentId)} ${escapeHtml(p.name)}</span>
                  <span class="text-[10px] text-slate-400">${p.createdAt || ''}</span>
                </div>
                <p class="text-sm font-bold text-slate-800 break-words">"${escapeHtml(p.message)}"</p>
              </div>
              <button type="button" class="archive-delete-btn flex-shrink-0 w-8 h-8 rounded-full bg-red-50 hover:bg-red-100 text-red-500 font-bold text-sm flex items-center justify-center transition-colors" data-id="${p.id}" title="삭제">🗑</button>
            </div>
          `;
        }).join('');
      }
    } catch (e) {
      archiveList.innerHTML = `<div class="text-center py-8 text-red-400">불러오지 못했습니다.</div>`;
    }
  });

  closeArchiveModalBtn.addEventListener('click', () => archiveModal.classList.add('hidden'));

  // 우측 하단에 QR코드 고정 렌더링 (스마트폰 전용 업로드 페이지로 연결)
  function renderQrCode() {
    const uploadUrl = new URL('upload.html', window.location.href).href;
    qrCodeContainer.innerHTML = '';
    new QRCode(qrCodeContainer, {
      text: uploadUrl,
      width: 100,
      height: 100,
      colorDark: '#1e293b',
      colorLight: '#ffffff'
    });
  }

  // QR 버튼으로 고정 카드 보이기/숨기기 토글
  qrBtn.addEventListener('click', () => {
    qrFixedCard.classList.toggle('hidden');
  });

  // 보관함에서 글 삭제 (화면에 떠있는 카드도 함께 제거)
  archiveList.addEventListener('click', async (e) => {
    const btn = e.target.closest('.archive-delete-btn');
    if (!btn) return;
    const id = btn.dataset.id;
    if (!confirm('이 방명록을 완전히 삭제할까요? 되돌릴 수 없어요!')) return;

    btn.disabled = true;
    try {
      await db.collection('posts').doc(id).delete();

      const cardObj = state.activeCards.find(c => c.id === id);
      if (cardObj) removeCard(cardObj, true);

      const itemEl = btn.closest('div.flex.items-center.gap-3');
      if (itemEl) itemEl.remove();
      if (!archiveList.querySelector('.archive-delete-btn')) {
        archiveList.innerHTML = `<div class="text-center py-8 text-slate-400">아직 작성된 방명록이 없습니다.</div>`;
      }
    } catch (err) {
      console.error('삭제 실패:', err);
      alert('삭제에 실패했어요. 다시 시도해주세요.');
      btn.disabled = false;
    }
  });

  // ============================================================
  // 14. 설정 모달 및 기타 유틸리티
  // ============================================================
  settingsBtn.addEventListener('click', () => settingsModal.classList.remove('hidden'));
  closeSettingsModalBtn.addEventListener('click', () => settingsModal.classList.add('hidden'));

  settingMaxCards.addEventListener('change', (e) => {
    state.maxCards = parseInt(e.target.value, 10);
    while (state.activeCards.length > state.maxCards) {
      removeCard(state.activeCards[0], true);
    }
  });
  settingSnowSpeed.addEventListener('change', (e) => {
    state.snowSpeed = e.target.value;
    initSnow();
  });

  // 사운드 토글
  soundToggleBtn.addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    soundIcon.textContent = state.soundEnabled ? '🔊' : '🔇';
  });

  // 전체화면 토글
  fullscreenBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  });

  // 창 크기 리사이즈 핸들러
  window.addEventListener('resize', () => {
    initSnow();
    initParticleCanvas();
  });

  // 유틸리티: HTML 이스케이프
  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // ============================================================
  // 16. 초기화
  // ============================================================
  window.addEventListener('DOMContentLoaded', () => {
    initSnow();
    renderSnow();
    initParticleCanvas();
    renderPuffParticles();
    runPhysicsLoop();
    populateClassAndNumberOptions();
    renderQrCode();

    ensureStatsSeed().then(registerVisit);
    subscribeToPosts();
  });

})();

