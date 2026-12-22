export function callServerless(endpoint, input = {}) {
  const api = globalThis.Telegram?.WebApp?.Serverless;
  if (!api?.call) {
    return Promise.reject(new Error("Откройте форум внутри Telegram Mini App."));
  }

  return new Promise((resolve, reject) => {
    api.call(endpoint, input, (error, result) => {
      if (error) reject(error);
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
