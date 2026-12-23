export const MAX_AVATAR_DATA_URL_LENGTH = 100_000;
export const MAX_POST_IMAGE_DATA_URL_LENGTH = 300_000;

export function resizeImageFile(file, maxDimension, maxDataUrlLength) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Не удалось прочитать файл."));
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Не удалось прочитать файл."));
        return;
      }
      const image = new Image();
      image.onerror = () => reject(new Error("Не удалось обработать изображение."));
      image.onload = () => {
        if (!image.width || !image.height) {
          reject(new Error("Изображение пустое или повреждено."));
          return;
        }

        let scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
        let quality = 0.82;
        let attempts = 0;
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("Браузер не смог подготовить изображение."));
          return;
        }

        const encode = () => {
          attempts += 1;
          if (attempts > 24) {
            reject(new Error("Фото слишком большое. Выберите изображение поменьше."));
            return;
          }

          let dataUrl;
          try {
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            dataUrl = canvas.toDataURL("image/webp", quality);
          } catch {
            reject(new Error("Браузер не смог подготовить изображение."));
            return;
          }
          if (dataUrl.length <= maxDataUrlLength) {
            resolve(dataUrl);
            return;
          }

          if (dataUrl.startsWith("data:image/webp") && quality > 0.5) {
            quality = Math.max(0.5, quality - 0.12);
          } else if (Math.max(canvas.width, canvas.height) > 64) {
            scale *= 0.75;
            quality = 0.82;
          } else {
            reject(new Error("Фото слишком большое. Выберите изображение поменьше."));
            return;
          }
          encode();
        };

        encode();
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
