/// <reference lib="webworker" />
import * as mammoth from 'mammoth';

/**
 * DOCX to HTML off the main thread (P7). Images come back as transferable
 * buffers instead of base64 strings; the viewer turns them into blob URLs.
 */
export const STYLE_MAP = [
  "p[style-name='Title'] => h1.docx-title:fresh",
  "p[style-name='Subtitle'] => p.docx-subtitle:fresh",
  "p[style-name='Quote'] => blockquote > p:fresh",
  "p[style-name='Intense Quote'] => blockquote.docx-intense > p:fresh",
  "p[style-name='Caption'] => p.docx-caption:fresh",
  "p[style-name='dv-align-center'] => p.docx-center:fresh",
  "p[style-name='dv-align-right'] => p.docx-right:fresh",
  "p[style-name='dv-align-both'] => p.docx-justify:fresh",
  "r[style-name='Code Char'] => code",
  "p[style-name='Code'] => pre:separator('\\n')",
];

interface Paragraph {
  styleName?: string | null;
  styleId?: string | null;
  alignment?: string | null;
}

type Transforms = {
  paragraph: (transform: (paragraph: Paragraph) => Paragraph) => (element: unknown) => unknown;
};

const transforms = (mammoth as unknown as { transforms: Transforms }).transforms;

const transformDocument = transforms.paragraph((paragraph) => {
  const plain = !paragraph.styleName || paragraph.styleName === 'Normal';
  const alignment = paragraph.alignment;
  if (plain && (alignment === 'center' || alignment === 'right' || alignment === 'both')) {
    const name = `dv-align-${alignment}`;
    return { ...paragraph, styleId: name, styleName: name };
  }
  return paragraph;
});

self.onmessage = async (event: MessageEvent<{ id: number; buffer: ArrayBuffer }>) => {
  const { id, buffer } = event.data;
  try {
    const images: Array<{ contentType: string; buffer: ArrayBuffer }> = [];
    const convertImage = mammoth.images.imgElement(async (image) => {
      const data = await image.readAsArrayBuffer();
      images.push({ contentType: image.contentType, buffer: data });
      return { src: '', 'data-dv-image': String(images.length - 1) } as unknown as { src: string };
    });
    const result = await mammoth.convertToHtml(
      { arrayBuffer: buffer },
      { styleMap: STYLE_MAP, transformDocument, convertImage },
    );
    self.postMessage(
      { id, html: result.value, messages: result.messages.length, images },
      images.map((item) => item.buffer),
    );
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
