
importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyAGvq3gpF-ZQvhmBrgeNdHhrniZ9T8lZho",
  authDomain: "amogus-af808.firebaseapp.com",
  projectId: "amogus-af808",
  storageBucket: "amogus-af808.firebasestorage.app",
  messagingSenderId: "286365336109",
  appId: "1:286365336109:web:20b9828dcbbca01e7daea4",
  measurementId: "G-HCKW4FGGF9"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload.notification?.title || 'AMOGUS SERVER';
  const options = {
    body: payload.notification?.body || 'Новое уведомление!',
    icon: './amogus_icon.png'
  };

  self.registration.showNotification(title, options);
});
