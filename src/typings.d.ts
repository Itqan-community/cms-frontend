/* eslint-disable @typescript-eslint/no-explicit-any */
declare module 'highlight.js/lib/core' {
  const hljs: any;
  export default hljs;
}

declare module 'highlight.js/lib/languages/*' {
  const language: (hljs?: any) => any;
  export default language;
}

/** The dependency-free page decoder and Canvas2D renderer of @quran.ws/engine (it ships no types). */
declare module '@quran.ws/engine/lite' {
  /** A word of a printed page: its `surah:ayah:word` key, its text and its box in page units. */
  export interface QvpLiteWord {
    index: number;
    surah: number;
    ayah: number;
    word: number;
    text: string;
    lineIndex: number;
    box: [number, number, number, number];
  }

  export interface QvpDrawOptions {
    scale?: number;
    x?: number;
    y?: number;
    ink?: string;
  }

  export class QvpLitePage {
    constructor(geometry: QvpGeometry);
    readonly width: number;
    readonly height: number;
    readonly number: number;
    readonly words: QvpLiteWord[];
    draw(
      ctx: CanvasRenderingContext2D,
      options?: QvpDrawOptions & { highlight?: number[]; band?: string }
    ): void;
    drawWords(ctx: CanvasRenderingContext2D, wordIndices: number[], options?: QvpDrawOptions): void;
    drawDecorations(ctx: CanvasRenderingContext2D, options?: QvpDrawOptions): void;
    hitTest(x: number, y: number): QvpLiteWord | null;
  }

  /** A page as plain records; `QvpLitePage` is made from one. */
  export interface QvpGeometry {
    width: number;
    height: number;
    number: number;
    words: QvpLiteWord[];
    decorations: { box: [number, number, number, number] | null }[];
  }

  export function decodePage(buffer: ArrayBuffer): QvpLitePage;
  export function decodeGeometry(buffer: ArrayBuffer): QvpGeometry;
}
