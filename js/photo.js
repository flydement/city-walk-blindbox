/**
 * 步履盲盒 · 路遇照片本地压缩工具
 * 将用户拍摄或挑选的街头照片压缩为轻量 JPEG DataURL（最大边 640px，约 35–60KB），
 * 以便安全保存在 localStorage 中，并可直接冲印进复古纪念车票。
 */

const MAX_EDGE = 640;
const JPEG_QUALITY = 0.74;

/** 读取图片文件并输出压缩后的 DataURL */
export function compressPhotoFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      reject(new Error('not-image'));
      return;
    }

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const { naturalWidth: w, naturalHeight: h } = img;
        if (!w || !h) {
          URL.revokeObjectURL(url);
          reject(new Error('invalid-dimensions'));
          return;
        }
        const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FBF9F4';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        URL.revokeObjectURL(url);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('load-failed'));
    };
    img.src = url;
  });
}

/** 加载 DataURL 为 HTMLImageElement（供车票 Canvas 绘制使用） */
export function loadPhotoImage(dataUrl) {
  return new Promise((resolve) => {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}
