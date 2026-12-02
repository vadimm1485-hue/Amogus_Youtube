const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { XMLParser } = require("fast-xml-parser");

async function main() {
  const serviceAccount = JSON.parse(
    process.env.FIREBASE_SERVICE_ACCOUNT
  );

  initializeApp({
  credential: cert(serviceAccount)
});

const db = getFirestore();
const messaging = getMessaging();

  // Получаем ID YouTube-канала
  let channelId = process.env.YOUTUBE_CHANNEL_ID;

  if (!channelId) {
    const response = await fetch("https://www.youtube.com/@amogus-grti");
    const html = await response.text();

    const match =
      html.match(/"channelId":"(UC[A-Za-z0-9_-]{22})"/) ||
      html.match(/"externalId":"(UC[A-Za-z0-9_-]{22})"/);

    if (!match) {
      throw new Error("Не удалось определить ID YouTube-канала.");
    }

    channelId = match[1];
  }

  console.log("YouTube channel:", channelId);

  // Загружаем RSS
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

  if (entries.length === 0) {
    console.log("Новых видео нет.");
    return;
  }

  const latest = entries[0];
  const latestId = latest["yt:videoId"];

  if (!latestId) {
    throw new Error("В RSS не найден ID видео.");
  }

  const stateRef = db.doc("system_state/latest_youtube_video");
  const state = await stateRef.get();

  // Первый запуск: запоминаем последнее видео без рассылки
  if (!state.exists) {
    await stateRef.set({ videoId: latestId });
    console.log("Первый запуск. Последнее видео сохранено.");
    return;
  }

  const previousId = state.data().videoId;

  if (previousId === latestId) {
    console.log("Новых видео нет.");
    return;
  }

  // Находим видео, появившиеся после прошлого запуска
  const previousIndex = entries.findIndex(
    video => video["yt:videoId"] === previousId
  );

  if (previousIndex === -1) {
    await stateRef.set({ videoId: latestId });
    console.log("Старое видео не найдено в RSS. Обновили состояние без рассылки.");
    return;
  }

  const newVideos = entries
    .slice(0, previousIndex)
    .reverse();

  const subscribersSnapshot = await db
    .collection("notification_subscribers")
    .get();

  const subscribers = subscribersSnapshot.docs;

  if (subscribers.length === 0) {
    console.log("Подписчиков пока нет.");
    await stateRef.set({ videoId: latestId });
    return;
  }

  for (const video of newVideos) {
    const videoId = video["yt:videoId"];
    const title = video.title || "Новое видео AMOGUS SERVER";
    const url = `https://www.youtube.com/watch?v=${videoId}`;

    console.log("Отправляем:", title);

    // FCM принимает максимум 500 токенов за отправку
    for (let i = 0; i < subscribers.length; i += 500) {
      const batch = subscribers.slice(i, i + 500);

      const tokens = batch
        .map(doc => doc.data().token)
        .filter(token => typeof token === "string" && token.length > 0);

      if (tokens.length === 0) continue;

      const result = await messaging.sendEachForMulticast({
        tokens,
        notification: {
          title: "Новое видео AMOGUS SERVER 👾",
          body: title
        },
        webpush: {
          fcmOptions: { link: url }
        }
      });

      console.log(
        `Успешно: ${result.successCount}, ошибок: ${result.failureCount}`
      );

      // Удаляем недействительные токены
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
          const token = tokens[index];

          for (const subscriber of batch) {
            if (subscriber.data().token === token) {
              deletions.push(subscriber.ref.delete());
            }
          }
        }
      });

      await Promise.all(deletions);
    }
  }

  // Сохраняем последнее обработанное видео
  await stateRef.set({ videoId: latestId });

  console.log("Проверка завершена.");
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
