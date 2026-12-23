export function callServerless(endpoint, input = {}) {
  const api = globalThis.Telegram?.WebApp?.Serverless;
  if (!api?.call) {
    return Promise.reject(new Error("Откройте форум внутри Telegram Mini App."));
  }

  return new Promise((resolve, reject) => {
    api.call(endpoint, input, (error, result) => {
      if (error) {
        if (typeof error === "string") reject(new Error(error));
        else if (error instanceof Error) reject(error);
        else reject({
          ...error,
          message: error.message || error.description || "Не удалось связаться с сервером.",
        });
      }
      else resolve(result);
    });
  });
}

export function getTelegramWebApp() {
  const webApp = globalThis.Telegram?.WebApp;
  if (!webApp) return null;
  webApp.ready();
  webApp.expand();
  return webApp;
}
