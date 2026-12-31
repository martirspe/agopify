import { isPlatformBrowser } from "@angular/common";
import {
  Injectable,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from "@angular/core";
import { StoreApiService } from "./store-api.service";
import { StoreStateService } from "./store-state.service";
import type { AnonymousCartActivity, AnonymousCartRevision } from "@agopify/contracts";

/** Separate, explicit recommendation consent; contact is never used to identify browsing. */
@Injectable({ providedIn: "root" })
export class ConversionSession {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly marketingContacts = signal<{ token: string; observedAt: number }[]>([]);
  readonly hasMarketingReference = computed(() =>
    this.marketingContacts().length > 0 && !this.state.store()?.isPreview,
  );

  captureMarketingReference(): void {
    const store = this.state.store();
    if (!this.browser || !store || store.isPreview) return;
    const token = new URLSearchParams(window.location.search).get("marketingRef");
    const key = `${this.key}:marketing-contacts`;
    let contacts = this.marketingContacts();
    try {
      const stored: unknown = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (Array.isArray(stored)) {
        contacts = stored.filter((contact) =>
          contact && typeof contact.token === "string" && /^[A-Za-z0-9_-]{32}$/.test(contact.token) &&
          Number.isSafeInteger(contact.observedAt),
        );
      }
    } catch {
      // Storage is optional.
    }
    const now = Date.now();
    contacts = contacts.filter(({ observedAt }) => now - observedAt < 7 * 86400000 && observedAt <= now);
    if (token && /^[A-Za-z0-9_-]{32}$/.test(token) && contacts.at(-1)?.token !== token) {
      contacts = [...contacts, { token, observedAt: now }];
    }
    contacts = contacts.length > 20 ? [contacts[0], ...contacts.slice(-19)] : contacts;
    this.marketingContacts.set(contacts);
    try {
      if (contacts.length) sessionStorage.setItem(key, JSON.stringify(contacts));
      else sessionStorage.removeItem(key);
    } catch {
      // Keep the contacts in memory for this visit.
    }
  }
  private readonly api = inject(StoreApiService);
  private readonly state = inject(StoreStateService);
  readonly consent = signal(false);
  readonly cartConsent = signal(false);
  private cartSession?: AnonymousCartRevision;
  readonly sessionId = signal<string | undefined>(undefined);
  readonly recoverySessionId = signal<string | undefined>(undefined);
  readonly recoveryToken = signal<string | undefined>(undefined);
  readonly recoveryChannel = signal<"EMAIL" | "WHATSAPP">("EMAIL");
  readonly personalizedSession = computed(() =>
    this.consent() ? this.sessionId() : undefined,
  );
  private get key() {
    return `agopify-conversion:${this.state.store()?.slug ?? ""}`;
  }
  init(): void {
    if (!this.browser || this.sessionId()) return;
    let id: string | null = null;
    try {
      id = sessionStorage.getItem(`${this.key}:session`);
    } catch {
      /* Storage may be blocked. */
    }
    id = id && /^[0-9a-f-]{36}$/.test(id) ? id : crypto.randomUUID();
    this.sessionId.set(id);
    this.recoverySessionId.set(crypto.randomUUID());
    try {
      sessionStorage.setItem(`${this.key}:session`, id);
      this.recoverySessionId.set(
        sessionStorage.getItem(`${this.key}:recovery-session`) ||
          this.recoverySessionId(),
      );
      sessionStorage.setItem(
        `${this.key}:recovery-session`,
        this.recoverySessionId()!,
      );
      this.recoveryToken.set(
        sessionStorage.getItem(`${this.key}:recovery`) || undefined,
      );
      this.recoveryChannel.set(sessionStorage.getItem(`${this.key}:recovery-channel`) === "WHATSAPP" ? "WHATSAPP" : "EMAIL");
      this.consent.set(
        sessionStorage.getItem(`${this.key}:consent`) === "true",
      );
      const stored = sessionStorage.getItem(`${this.key}:cart-session`);
      if (stored) {
        const [sessionId, revision] = stored.split(":");
        if (/^[0-9a-f-]{36}$/.test(sessionId) && Number.isSafeInteger(Number(revision))) {
          this.cartSession = { sessionId, revision: Number(revision) };
          this.cartConsent.set(true);
        }
      }
    } catch {
      /* The selection remains usable for this visit. */
    }
  }
  setConsent(allowed: boolean): void {
    this.init();
    this.consent.set(allowed);
    try {
      sessionStorage.setItem(`${this.key}:consent`, String(allowed));
    } catch {
      /* Optional storage. */
    }
    if (!allowed && this.sessionId())
      void this.api.forgetBehavior(this.sessionId()!).catch(() => undefined);
  }
  setCartConsent(allowed: boolean, hasItems: boolean): void {
    this.init();
    if (this.state.store()?.isPreview || allowed === this.cartConsent()) return;
    this.cartConsent.set(allowed);
    if (allowed) {
      this.cartSession = { sessionId: crypto.randomUUID(), revision: 0 };
      this.recordCart(hasItems ? "ACTIVE" : "EMPTY");
    } else {
      this.recordCart("FORGET");
      this.cartSession = undefined;
      try {
        sessionStorage.removeItem(`${this.key}:cart-session`);
      } catch {
        /* Storage may be blocked. */
      }
    }
  }
  private nextCartRevision(): AnonymousCartRevision | undefined {
    if (!this.cartSession || this.state.store()?.isPreview) return;
    const { sessionId, revision } = this.cartSession;
    this.cartSession = { sessionId, revision: revision + 1 };
    try {
      sessionStorage.setItem(`${this.key}:cart-session`, `${sessionId}:${revision + 1}`);
    } catch {
      /* The session remains available in memory. */
    }
    return this.cartSession;
  }
  recordCart(action: AnonymousCartActivity["action"]): void {
    const revision = this.nextCartRevision();
    if (revision) {
      void this.api.anonymousCart({ ...revision, action, consent: action !== "FORGET" })
        .catch(() => undefined);
    }
  }
  checkoutCart(): AnonymousCartRevision | undefined {
    this.init();
    return this.nextCartRevision();
  }
  beginCartCheckout(): void {
    this.init();
    if (this.cartConsent()) this.recordCart("CHECKOUT");
  }
  remember(token: string | undefined, channel?: "EMAIL" | "WHATSAPP"): void {
    this.recoveryToken.set(token);
    if (channel) this.recoveryChannel.set(channel);
    if (!token) this.recoverySessionId.set(crypto.randomUUID());
    try {
      if (token) {
        sessionStorage.setItem(`${this.key}:recovery`, token);
        sessionStorage.setItem(`${this.key}:recovery-channel`, this.recoveryChannel());
      }
      else {
        sessionStorage.removeItem(`${this.key}:recovery`);
        sessionStorage.setItem(
          `${this.key}:recovery-session`,
          this.recoverySessionId()!,
        );
      }
    } catch {
      /* Optional storage. */
    }
  }
  async record(handle: string, kind: "VIEW" | "CART"): Promise<void> {
    if (!this.consent() || !this.sessionId() || this.state.store()?.isPreview)
      return;
    try {
      await this.api.behavior(this.sessionId()!, handle, kind);
    } catch {
      /* Optional personalization does not block buying. */
    }
  }
  checkoutContacts(accepted: boolean) {
    return accepted && this.hasMarketingReference() ? this.marketingContacts() : undefined;
  }

  checkoutToken(): string | undefined {
    const token = this.recoveryToken();
    if (token && Number(token.split(".")[1]) <= Date.now()) {
      this.remember(undefined);
      return undefined;
    }
    return token;
  }
}
