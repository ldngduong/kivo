export interface FirecrawlCredentials {
  apiKey: string;
  apiUrl?: string;
}

export interface FirecrawlScrapeRequest {
  url: string;
  formats?: (
    'markdown' | 'branding' | 'html' | 'rawHtml' | 'links' | 'screenshot'
  )[];
  timeout?: number;
}

export interface FirecrawlMetadata {
  title?: string;
  description?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  favicon?: string;
  sourceURL?: string;
  statusCode?: number;
  [key: string]: unknown;
}

export interface FirecrawlBrandingImages {
  logo?: string;
  favicon?: string;
  ogImage?: string;
  [key: string]: unknown;
}

export interface FirecrawlBranding {
  images?: FirecrawlBrandingImages;
  [key: string]: unknown;
}

export interface FirecrawlScrapeData {
  markdown?: string;
  metadata?: FirecrawlMetadata;
  branding?: FirecrawlBranding;
  [key: string]: unknown;
}

export interface FirecrawlScrapeResponse {
  success: boolean;
  data?: FirecrawlScrapeData;
  error?: string;
  message?: string;
}

export interface FirecrawlExtractedResult {
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  faviconUrl: string | null;
  markdown?: string | null;
}
