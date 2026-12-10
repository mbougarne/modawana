import type { ComponentType, ReactNode } from 'react';
import type { DraftInput, Locale, PageBlockDocument } from '../api/content';

/** The working page the canvas renders through the host preview endpoint. */
export type PageCanvasInput = Pick<
  DraftInput,
  'title' | 'summary' | 'page_template' | 'cover_media_id' | 'media_presentations'
> & {
  key: string;
  locale: Locale;
  page_blocks: PageBlockDocument;
};

export type CanvasBuilderProps = {
  value: PageBlockDocument;
  title: string;
  summary: string;
  locale: Locale;
  csrf: string;
  onChange: (value: PageBlockDocument) => void;
  page: PageCanvasInput;
  settings: ReactNode;
  toolbar: HTMLElement | null;
  preview: boolean;
  setPreview: (preview: boolean) => void;
  save: () => void;
};

/**
 * A page builder compiled into the admin at build time. The open-source build
 * registers none and edits block pages with the outline builder; a managed
 * build can include the Pro Builder module, which registers its canvas here.
 */
export type BuilderExtension = {
  CanvasBuilder: ComponentType<CanvasBuilderProps>;
};

let registered: BuilderExtension | undefined;

export function registerBuilderExtension(extension: BuilderExtension) {
  registered = extension;
}

export function builderExtension() {
  return registered;
}
