import { PICTURE_PIXELS } from "@/lib/payee-picture";

/** Any picture the browser can read, fitted whole on a white square: a wide logo isn't cut off. */
export function squarePicture(source: string) {
  return new Promise<string>((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = PICTURE_PIXELS;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "white";
      context.fillRect(0, 0, PICTURE_PIXELS, PICTURE_PIXELS);
      const scale = PICTURE_PIXELS / Math.max(image.naturalWidth, image.naturalHeight, 1);
      const [width, height] = [image.naturalWidth * scale, image.naturalHeight * scale];
      context.imageSmoothingQuality = "high";
      context.drawImage(image, (PICTURE_PIXELS - width) / 2, (PICTURE_PIXELS - height) / 2, width, height);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    image.onerror = () => reject(new Error("unreadable"));
    image.src = source;
  });
}

/** A chosen file as a data URL. */
export const readPicture = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
