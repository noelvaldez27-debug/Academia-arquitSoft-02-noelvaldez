/** OCR local inyectado por la raíz de composición del worker. */
export interface OcrMaterialPort {
  reconocer(imagen: Buffer): Promise<string>;
}
