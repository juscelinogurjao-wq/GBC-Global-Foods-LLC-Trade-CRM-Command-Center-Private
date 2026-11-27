export interface ExtensionInboxItem {
  id: string;
  createdAt: string;
  sourceTitle?: string;
  conversationText?: string;
  modelUsed?: string;
  transcripts: { fileName: string; text: string }[];
  extracted: Record<string, unknown>;
  offersToSync?: Record<string, unknown>[];
}

const CHROME_EXTENSION_ORIGIN_RE = /^chrome-extension:\/\/[a-p]{32}$/;

/**
 * Validates whether an incoming Origin header is permitted to call the extension/Gemini bridge routes.
 * Allows Chrome extension origins and the host's own origin; blocks arbitrary third-party web origins.
 */
export function isAllowedBridgeOrigin(
  origin: string | undefined,
  requestHost: string | undefined
): boolean {
  if (!origin) return false;
  if (CHROME_EXTENSION_ORIGIN_RE.test(origin)) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    if (requestHost && parsed.host.toLowerCase() === requestHost.toLowerCase()) {
      return true;
    }
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export class ExtensionInboxStore {
  private items: ExtensionInboxItem[] = [];
  private readonly maxItems: number;

  constructor(maxItems = 50) {
    this.maxItems = maxItems;
  }

  add(item: Omit<ExtensionInboxItem, 'id' | 'createdAt'>): ExtensionInboxItem {
    const entry: ExtensionInboxItem = {
      id: `ext-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      ...item,
    };
    this.items = [entry, ...this.items].slice(0, this.maxItems);
    return entry;
  }

  list(): ExtensionInboxItem[] {
    return [...this.items];
  }

  acknowledge(ids: string[]): number {
    if (!Array.isArray(ids) || ids.length === 0) return 0;
    const set = new Set(ids);
    const before = this.items.length;
    this.items = this.items.filter((item) => !set.has(item.id));
    return before - this.items.length;
  }

  clear(): void {
    this.items = [];
  }
}
