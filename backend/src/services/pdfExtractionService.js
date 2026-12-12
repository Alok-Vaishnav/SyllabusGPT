import { PDFParse } from "pdf-parse";

export function createPdfExtractionService() {
  return {
    async extractText(pdfBuffer) {
      if (!Buffer.isBuffer(pdfBuffer)) {
        throw new Error("PDF input must be a Buffer.");
      }

      if (pdfBuffer.length === 0) {
        throw new Error("PDF buffer is empty.");
      }

      const pdfSignature = Buffer.from("%PDF-");
      if (!pdfBuffer.subarray(0, 1024).includes(pdfSignature)) {
        throw new Error("File does not contain a valid PDF signature.");
      }

      let parser;
      try {
        parser = new PDFParse({ data: pdfBuffer });
        const result = await parser.getText();
        const text = result.text?.trim() || "";

        if (!text) {
          throw new Error("PDF contains no extractable text.");
        }

        return {
          text,
          numPages: result.numpages || 0,
          info: result.info || {},
        };
      } catch (error) {
        if (error.message.includes("no extractable text")) {
          throw error;
        }
        if (error.message.includes("password")) {
          throw new Error("PDF is password-protected and cannot be extracted.");
        }
        throw new Error(`Failed to parse PDF: ${error.message}`);
      } finally {
        if (parser) {
          await parser.destroy().catch(() => {
          });
        }
      }
    },
  };
}
