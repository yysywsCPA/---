export function downloadText(filename: string, text: string, mime = 'application/json'): void {
  const bridge = (window as unknown as { AndroidBridge?: { saveTextFile?: (filename: string, text: string, mime: string) => string } })
    .AndroidBridge;
  if (bridge && typeof bridge.saveTextFile === 'function') {
    try {
      bridge.saveTextFile(filename, text, mime);
      return;
    } catch {
      // fall through to browser download
    }
  }
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadJson(filename: string, value: unknown): void {
  downloadText(filename, JSON.stringify(value, null, 2), 'application/json');
}
