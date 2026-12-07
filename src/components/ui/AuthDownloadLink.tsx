"use client";

import React from "react";
import { downloadAuthenticated } from "@/lib/client-auth";

interface AuthDownloadLinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  href: string;
  filename?: string;
  children: React.ReactNode;
}

/**
 * `<a href="/api/...">` replacement that fetches the file with the session
 * token attached and saves it via a blob download. Works even when the browser
 * refuses to send the session cookie (iframe previews, restrictive privacy
 * settings) where a plain anchor would just return 401.
 */
export function AuthDownloadLink({ href, filename, children, onClick, ...rest }: AuthDownloadLinkProps) {
  const [busy, setBusy] = React.useState(false);

  return (
    <a
      {...rest}
      href={href}
      aria-busy={busy}
      onClick={async (event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        try {
          await downloadAuthenticated(href, filename);
        } catch (err) {
          console.error("İndirme hatası:", err);
          window.alert("Dosya indirilemedi. Lütfen oturumunuzu yenileyip tekrar deneyin.");
        } finally {
          setBusy(false);
        }
      }}
    >
      {children}
    </a>
  );
}
