import mammoth from 'mammoth';
/** Text extraction itself. Runs inside resumeTextWorker so a hostile file cannot stall the API. */
export async function extractTextFromDocument(buffer, kind) {
    if (kind === 'pdf') {
        const { PDFParse } = await import('pdf-parse');
        const parser = new PDFParse({ data: buffer });
        try {
            const result = await parser.getText();
            return (result.text || '').trim();
        }
        finally {
            await parser.destroy();
        }
    }
    const { value } = await mammoth.extractRawText({ buffer });
    return value.trim();
}
