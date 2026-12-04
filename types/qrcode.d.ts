// Minimal types for the parts of qrcode 1.5 the admin uses (the package ships none).
declare module "qrcode" {
  type Options = {
    errorCorrectionLevel?: "L" | "M" | "Q" | "H";
    margin?: number;
    width?: number;
    color?: { dark?: string; light?: string };
  };
  export function toString(text: string, options: Options & { type: "svg" }): Promise<string>;
  export function toBuffer(text: string, options: Options & { type?: "png" }): Promise<Buffer>;
  const QRCode: { toString: typeof toString; toBuffer: typeof toBuffer; toFile(path: string, text: string, options: Options & { type?: "svg" | "png" }): Promise<void> };
  export default QRCode;
}
