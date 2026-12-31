export const MAX_PROOF_IMAGES = 4;
const MAX_DIMENSION = 1200;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`读取图片失败：${file.name}`));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解析失败'));
    img.src = src;
  });
}

/** 将用户选择的图片压缩为 data URL，便于随本地数据/备份保存（单张控制在数百 KB 内）。 */
export async function fileToProofDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error(`仅支持图片文件：${file.name}`);
  const raw = await readAsDataUrl(file);
  if (!raw) throw new Error(`读取图片失败：${file.name}`);
  const img = await loadImage(raw);
  let width = img.naturalWidth || img.width || 1;
  let height = img.naturalHeight || img.height || 1;
  if (Math.max(width, height) > MAX_DIMENSION) {
    const scale = MAX_DIMENSION / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return raw;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  try {
    const compressed = canvas.toDataURL('image/jpeg', 0.78);
    return compressed && compressed.startsWith('data:image/') ? compressed : raw;
  } catch {
    return raw;
  }
}

export async function readProofImageFiles(files: FileList | File[]): Promise<string[]> {
  const list = Array.from(files);
  if (list.length === 0) return [];
  const out: string[] = [];
  for (const file of list) {
    out.push(await fileToProofDataUrl(file));
  }
  return out;
}

const MAX_BG_DIMENSION = 1920;

/** 将用户选择的背景图片压缩为 data URL（最大 1920px、JPEG 质量 0.82），便于保存在本地数据中。 */
export async function fileToBackgroundDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error(`仅支持图片文件：${file.name}`);
  const raw = await readAsDataUrl(file);
  if (!raw) throw new Error(`读取图片失败：${file.name}`);
  const img = await loadImage(raw);
  let width = img.naturalWidth || img.width || 1;
  let height = img.naturalHeight || img.height || 1;
  if (Math.max(width, height) > MAX_BG_DIMENSION) {
    const scale = MAX_BG_DIMENSION / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return raw;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  try {
    const compressed = canvas.toDataURL('image/jpeg', 0.82);
    return compressed && compressed.startsWith('data:image/') ? compressed : raw;
  } catch {
    return raw;
  }
}
