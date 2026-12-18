// Firebase 프로젝트 설정 (Firestore만 사용 - Storage/Analytics는 사용하지 않음)
const firebaseConfig = {
  apiKey: "AIzaSyD1flzJa8kCASZzyXWVl5P5vc7k1Zryeg4",
  authDomain: "guahm-b4094.firebaseapp.com",
  projectId: "guahm-b4094",
  storageBucket: "guahm-b4094.firebasestorage.app",
  messagingSenderId: "506404374944",
  appId: "1:506404374944:web:caff17dda8192796583cc5"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
