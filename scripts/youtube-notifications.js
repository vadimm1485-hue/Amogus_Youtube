
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { XMLParser } = require("fast-xml-parser");

async function main() {
  const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  const channelId = process.env.YOUTUBE_CHANNEL_ID;
  const apiKey = process.env.YOUTUBE_API_KEY;

  if (!channelId) throw new Error("Нет YOUTUBE_CHANNEL_ID");
  if (!apiKey) throw new Error("Нет YOUTUBE_API_KEY");

  initializeApp({ credential: cert(serviceAccount) });

  const db = getFirestore();
  const messaging = getMessaging();

  const subscribersSnapshot = await db
    .collection("notification_subscribers")
    .get();

  const subscribers = subscribersSnapshot.docs;
  if (process.env.GITHUB_EVENT_NAME === "workflow_dispatch") {
  const testDoc = await db
    .collection("notification_subscribers")
    .doc("G551x8ZbKEbBGCE2S5lYhGe21yo2")
    .get();

  const testToken = testDoc.data()?.token;

  if (!testToken) {
    throw new Error("Тестовый токен не найден");
  }

  await messaging.send({
    token: testToken,
    notification: {
      title: "AMOGUS SERVER 👾",
      body: "Тестовое Push-уведомление через Firebase!"
    }
  });

    console.log("Тестовое Push-уведомление отправлено.");
  return;
}
  
const subscribersWithTokens = subscribers.filter(doc => {
  const token = doc.data().token;
  return typeof token === "string" && token.length > 0;
});

console.log("Всего подписчиков:", subscribers.length);
console.log("Подписчиков с токенами:", subscribersWithTokens.length);
  async function sendPush(title, body, url) {
    const validDocs = subscribers.filter(doc => {
      const token = doc.data().token;
      return typeof token === "string" && token.length > 0;
    });

    if (validDocs.length === 0) {
      console.log("Нет подписчиков с токенами.");
      return;
    }

    for (let i = 0; i < validDocs.length; i += 500) {
      const batch = validDocs.slice(i, i + 500);
      const tokens = batch.map(doc => doc.data().token);

      const result = await messaging.sendEachForMulticast({
        tokens,
        notification: { title, body },
        webpush: { fcmOptions: { link: url } }
      });

      console.log(
        `Успешно: ${result.successCount}, ошибок: ${result.failureCount}`
      );

      const invalidCodes = [
        "messaging/registration-token-not-registered",
        "messaging/invalid-registration-token"
      ];

      const deletions = [];

      result.responses.forEach((response, index) => {
        if (
          !response.success &&
          invalidCodes.includes(response.error?.code)
        ) {
          deletions.push(batch[index].ref.delete());
        }
      });

      await Promise.all(deletions);
    }
  }

  // 1. Проверяем новые видео
  console.log("Проверяем новые видео...");

  const rssResponse = await fetch(
    `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`
  );

  if (!rssResponse.ok) {
    throw new Error("Не удалось загрузить YouTube RSS.");
  }

  const xml = await rssResponse.text();
  const parser = new XMLParser();
  const feed = parser.parse(xml).feed;

  let entries = feed?.entry || [];
  if (!Array.isArray(entries)) entries = [entries];

  const videoStateRef = db.doc("system_state/latest_youtube_video");

  if (entries.length > 0) {
    const latestId = entries[0]["yt:videoId"];
    const state = await videoStateRef.get();

    if (!state.exists) {
      await videoStateRef.set({ videoId: latestId });
      console.log("Первый запуск: последнее видео сохранено.");
    } else {
      const previousId = state.data().videoId;

      if (previousId !== latestId) {
        const previousIndex = entries.findIndex(
          video => video["yt:videoId"] === previousId
        );

        if (previousIndex === -1) {
          await videoStateRef.set({ videoId: latestId });
          console.log("Старое видео не найдено. Состояние обновлено.");
        } else {
          const newVideos = entries.slice(0, previousIndex).reverse();

          for (const video of newVideos) {
            const id = video["yt:videoId"];
            const title = video.title || "Новое видео AMOGUS SERVER";
            const url = `https://www.youtube.com/watch?v=${id}`;

            console.log("Новое видео:", title);

            await sendPush(
              "Новое видео AMOGUS SERVER 👾",
              title,
              url
            );
          }

          await videoStateRef.set({ videoId: latestId });
        }
      } else {
        console.log("Новых видео нет.");
      }
    }
  } else {
    console.log("В RSS пока нет видео.");
  }

  // 2. Проверяем активные стримы
  console.log("Проверяем активные стримы...");

  const params = new URLSearchParams({
    part: "snippet",
    channelId,
    type: "video",
    eventType: "live",
    order: "date",
    maxResults: "10",
    key: apiKey
  });

  const liveResponse = await fetch(
    `https://www.googleapis.com/youtube/v3/search?${params}`
  );

  const liveData = await liveResponse.json();

  if (!liveResponse.ok) {
    throw new Error(
      "Ошибка YouTube API: " +
      (liveData.error?.message || liveResponse.status)
    );
  }

  const liveItems = liveData.items || [];

  const liveStateRef = db.doc(
    "system_state/live_stream_notifications"
  );

  const liveState = await liveStateRef.get();
  const notifiedIds = liveState.exists
    ? liveState.data().notifiedVideoIds || []
    : [];

  for (const item of liveItems) {
    const videoId = item.id?.videoId;

    if (!videoId || notifiedIds.includes(videoId)) continue;

    const title = item.snippet?.title || "Новый стрим AMOGUS SERVER";
    const url = `https://www.youtube.com/watch?v=${videoId}`;

    console.log("Обнаружен новый активный стрим:", title);

    await sendPush(
      "🔴 AMOGUS SERVER НАЧАЛ СТРИМ!",
      title,
      url
    );

    notifiedIds.push(videoId);

    await liveStateRef.set({
      notifiedVideoIds: notifiedIds.slice(-100)
    });
  }

  if (liveItems.length === 0) {
    console.log("Сейчас активных стримов нет.");
  }

  console.log("Проверка завершена.");
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
