import type { Locale } from './content';

export interface ResourceReference {
  kind: 'page' | 'article' | 'doc' | 'lesson';
  key: string;
  fallback_locale?: Locale;
}

export interface ResourceDestination {
  title?: string;
  url?: string;
  locale?: Locale;
  reason?: string;
}

export interface ResourceUse {
  source: 'page' | 'menu';
  key?: string;
  locale?: Locale;
  revision_id: string;
  title?: string;
  placement: string;
  draft: boolean;
  live: boolean;
}

export interface ResourceUsage {
  destinations: Partial<Record<Locale, ResourceDestination>>;
  items: ResourceUse[];
  next?: string;
}
