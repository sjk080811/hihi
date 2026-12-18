/**
 * 스마트폰 전용 업로드 페이지 스크립트
 * - QR코드로 접속해서 카메라 촬영/영상 녹화 후 Firestore에 바로 저장
 * - 대형 화면(index.html)은 Firestore 실시간 구독으로 이 글을 즉시 받아 띄움
 */
(function () {
  'use strict';

  const MAX_MEDIA_DATA_URL_LENGTH = 900000; // Firestore 문서 1MB 제한 대비 안전 마진

  // DOM 캐싱
  const inputGrade = document.getElementById('inputGrade');
  const inputClassNum = document.getElementById('inputClassNum');
  const inputStudentNum = document.getElementById('inputStudentNum');
  const inputName = document.getElementById('inputName');
  const inputMessage = document.getElementById('inputMessage');
  const charCount = document.getElementById('charCount');

  const tabCameraBtn = document.getElementById('tabCameraBtn');
  const tabNoneBtn = document.getElementById('tabNoneBtn');
  const cameraViewContainer = document.getElementById('cameraViewContainer');
  const noneViewContainer = document.getElementById('noneViewContainer');

  const webcamVideo = document.getElementById('webcamVideo');
  const cameraCaptureCanvas = document.getElementById('cameraCaptureCanvas');
  const snapPhotoBtn = document.getElementById('snapPhotoBtn');
  const recordVideoBtn = document.getElementById('recordVideoBtn');
  const recordCountdownOverlay = document.getElementById('recordCountdownOverlay');
  const recordCountdownText = document.getElementById('recordCountdownText');
  const recordProgressBar = document.getElementById('recordProgressBar');
  const startCameraBtn = document.getElementById('startCameraBtn');
  const cameraPlaceholder = document.getElementById('cameraPlaceholder');

  const mediaPreviewArea = document.getElementById('mediaPreviewArea');
  const previewImage = document.getElementById('previewImage');
  const previewVideo = document.getElementById('previewVideo');
  const resetMediaBtn = document.getElementById('resetMediaBtn');
  const shapeSelectorBtns = document.querySelectorAll('.shape-selector-btn');

  const uploadForm = document.getElementById('uploadForm');
  const submitBtn = document.getElementById('submitPostBtn');
  const successBanner = document.getElementById('successBanner');

  const state = {
    activeMediaTab: 'camera',
    capturedMedia: null,
    selectedShape: 'circle',
    cameraStream: null,
    mediaRecorder: null,
    recordedChunks: []
  };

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

  // 글자 수 카운터
  inputMessage.addEventListener('input', () => {
    charCount.textContent = inputMessage.value.length;
  });

  // 탭 전환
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

  // 카메라 제어
  async function startCamera() {
    try {
      if (state.cameraStream) stopCamera();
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

  startCameraBtn.addEventListener('click', startCamera);

  // 사진 찍기
  snapPhotoBtn.addEventListener('click', () => {
    if (!state.cameraStream) {
      alert('카메라가 켜져 있지 않습니다.');
      return;
    }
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

  // 3초 영상 녹화
  recordVideoBtn.addEventListener('click', () => {
    if (!state.cameraStream) {
      alert('카메라가 켜져 있지 않습니다.');
      return;
    }

    recordCountdownOverlay.classList.remove('hidden');
    recordProgressBar.style.width = '0%';
    recordVideoBtn.disabled = true;
    snapPhotoBtn.disabled = true;

    state.recordedChunks = [];
    let mimeType = 'video/webm';
    if (!MediaRecorder.isTypeSupported('video/webm')) {
      mimeType = 'video/mp4';
    }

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

  resetMediaBtn.addEventListener('click', () => {
    state.capturedMedia = null;
    previewImage.src = '';
    previewVideo.src = '';
    mediaPreviewArea.classList.add('hidden');
  });

  // 도형 선택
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
    [previewImage, previewVideo].forEach(el => {
      el.classList.remove('shape-circle', 'shape-square', 'shape-triangle');
      if (shape === 'square') el.classList.add('shape-square');
      else if (shape === 'triangle') el.classList.add('shape-triangle');
      else el.classList.add('shape-circle');
    });
  }

  // 폼 전체 초기화 (제출 성공 후 다음 사람이 바로 이어서 쓸 수 있도록)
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
  }

  // 제출 -> Firestore 저장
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
    if (!message) {
      alert('축제 한마디를 입력해주세요!');
      return;
    }
    const studentId = `${grade}학년 ${classNum}반 ${studentNum}번`;

    let mediaType = state.capturedMedia ? state.capturedMedia.type : 'none';
    let mediaData = state.capturedMedia ? state.capturedMedia.data : null;

    if (mediaData && mediaData.length > MAX_MEDIA_DATA_URL_LENGTH) {
      alert(mediaType === 'video'
        ? '영상 용량이 너무 커서 저장할 수 없어요. 글만 먼저 올라갑니다!'
        : '사진 용량이 너무 커서 저장할 수 없어요. 글만 먼저 올라갑니다!');
      mediaType = 'none';
      mediaData = null;
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span>⏳</span><span>하늘로 올리는 중...</span>';

    try {
      await db.collection('posts').add({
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

      successBanner.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      resetUploadForm();
      setTimeout(() => successBanner.classList.add('hidden'), 4000);
    } catch (err) {
      console.error('업로드 실패:', err);
      alert('업로드에 실패했어요. 네트워크를 확인하고 다시 시도해주세요.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<span>🚀</span><span>대형 화면으로 띄우기!</span>';
    }
  });

  // 초기화
  populateClassAndNumberOptions();
  startCamera();
})();
