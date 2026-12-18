import QRCode from 'qrcode';

export async function makeQr(text: string, width = 320): Promise<string> {
  try {
    return await QRCode.toDataURL(text, { margin: 1, width, color: { dark: '#17191b', light: '#ffffff' } });
  } catch {
    return '';
  }
}
