// Minimal types for the parts of qrcode 1.5 this project uses (the package ships none).
declare module "qrcode" {
  type Options = {
    errorCorrectionLevel?: "L" | "M" | "Q" | "H";
    margin?: number;
    width?: number;
    color?: { dark?: string; light?: string };
  };
  export function toString(text: string, options: Options & { type: "svg" }): Promise<string>;
  export function toBuffer(text: string, options: Options & { type?: "png" }): Promise<Buffer>;
  /** The raw code: `data` holds size × size modules, row by row; non-zero is dark. */
  export function create(text: string, options?: Pick<Options, "errorCorrectionLevel">): { modules: { size: number; data: Uint8Array } };
  const QRCode: { create: typeof create; toString: typeof toString; toBuffer: typeof toBuffer; toFile(path: string, text: string, options: Options & { type?: "svg" | "png" }): Promise<void> };
  export default QRCode;
}
