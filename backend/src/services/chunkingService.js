import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";

export function createChunkingService(config = {}) {
  const {
    chunkSize = 1000,
    chunkOverlap = 200,
    separators = ["\n\n", "\n", ". ", " ", ""],
  } = config;

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize,
    chunkOverlap,
    separators,
  });

  return {
    async splitText(text, metadata = {}) {
      if (typeof text !== "string") {
        throw new Error("Text input must be a string.");
      }

      const trimmedText = text.trim();

      if (!trimmedText) {
        throw new Error("Text is empty.");
      }

      try {
        const chunks = await splitter.splitText(trimmedText);

        return chunks.map((chunk, index) => ({
          index: index + 1,
          text: chunk,
          metadata: {
            ...metadata,
            chunkIndex: index + 1,
            totalChunks: chunks.length,
          },
        }));
      } catch (error) {
        throw new Error(`Failed to split text: ${error.message}`);
      }
    },

    getConfig() {
      return {
        chunkSize,
        chunkOverlap,
        separators,
      };
    },
  };
}
