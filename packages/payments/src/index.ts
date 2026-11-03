import { upiPaymentQrInputSchema, type UpiPaymentQrInput } from "@pos/contracts";
import qrcode from "qrcode-generator";

/** Static payee URI. Generation does not validate ownership or execute a payment. */
export function createUpiPaymentUri(input: UpiPaymentQrInput): string {
  const { upiId, payeeName } = upiPaymentQrInputSchema.parse(input);
  return `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&cu=INR`;
}

/**
 * A real encoded QR with medium error correction, a four-module quiet zone and
 * six integer pixels per module. SVG contains no user text, links or scripts.
 * No amount/reference is embedded: the scanner's payment app collects those.
 */
export function createUpiPaymentQr(input: UpiPaymentQrInput): { upiUri: string; svg: string } {
  const upiUri = createUpiPaymentUri(input);
  const qr = qrcode(0, "M");
  // The URI is ASCII because both user-controlled fields are percent encoded.
  qr.addData(upiUri, "Byte");
  qr.make();
  const modules = qr.getModuleCount();
  const quietZone = 4;
  const size = modules + quietZone * 2;
  const pixels = size * 6;
  const paths: string[] = [];
  for (let row = 0; row < modules; row++) {
    for (let column = 0; column < modules;) {
      if (!qr.isDark(row, column)) { column++; continue; }
      const start = column;
      while (column < modules && qr.isDark(row, column)) column++;
      const width = column - start;
      paths.push(`M${start + quietZone} ${row + quietZone}h${width}v1h-${width}z`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels}" height="${pixels}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="UPI payment QR"><rect width="${size}" height="${size}" fill="#fff"/><path d="${paths.join("")}" fill="#000"/></svg>`;
  return { upiUri, svg };
}
