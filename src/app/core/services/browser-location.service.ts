import { Injectable } from '@angular/core';

/** The browser's address bar and framing, behind a seam the specs can stub. */
@Injectable({ providedIn: 'root' })
export class BrowserLocation {
  /** The page's query string without the leading `?`, as the browser has it. */
  query(): string {
    return window.location.search.replace(/^\?/, '');
  }

  /** Leaves the app for `url`, in this tab. */
  assign(url: string): void {
    window.location.assign(url);
  }

  /**
   * True when this document is inside a frame. A cross-origin parent can make reading `top`
   * throw; that is a frame too.
   */
  isFramed(): boolean {
    try {
      return window.top !== window.self;
    } catch {
      return true;
    }
  }
}
