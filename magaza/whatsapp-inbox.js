(() => {
  "use strict";

  const params = new URLSearchParams(location.search);
  const org = params.get("org");
  const status = document.getElementById("status");
  const messages = document.getElementById("messages");
  const refresh = document.getElementById("refresh");
  const more = document.getElementById("more");
  const format = new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul",
  });
  let cursor = null;
  let controller;

  function render(message) {
    const row = document.createElement("li");
    const meta = document.createElement("div");
    meta.className = "wa-message-meta";
    const sender = document.createElement("strong");
    sender.textContent = message.sender || "WhatsApp kullanıcısı";
    const time = document.createElement("time");
    time.dateTime = message.at;
    time.textContent = format.format(new Date(message.at));
    const body = document.createElement("p");
    body.textContent = message.body || ({
      image: "Görsel", video: "Video", audio: "Ses", document: "Belge",
      location: "Konum", contacts: "Kişi kartı", sticker: "Çıkartma",
      reaction: "Tepki", interactive: "Etkileşimli yanıt",
    })[message.type] || "WhatsApp bildirimi";
    meta.append(sender, time);
    row.append(meta, body);
    return row;
  }

  async function load(reset) {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    refresh.disabled = true;
    more.disabled = true;
    status.textContent = "Mesajlar yükleniyor…";
    try {
      const auth = window.parent.__konakErpClient?.auth;
      const session = auth && (await auth.getSession()).data?.session;
      if (!org || !session?.access_token) {
        messages.replaceChildren();
        more.hidden = true;
        status.textContent = "WhatsApp gelen kutusunu şirketinizin KONAK ERP oturumundan açın.";
        return;
      }
      const url = new URL("https://rwylhxrtggsicieuyjrm.supabase.co/functions/v1/konak-whatsapp-erp/inbox");
      url.searchParams.set("org", org);
      if (!reset && cursor) url.searchParams.set("before", cursor);
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        redirect: "error",
        signal: AbortSignal.any([current.signal, AbortSignal.timeout(12000)]),
      });
      if (controller !== current) return;
      if (response.status === 401 || response.status === 403) {
        messages.replaceChildren();
        more.hidden = true;
        cursor = null;
        status.textContent = "WhatsApp gelen kutusunu görüntüleme yetkiniz yok.";
        return;
      }
      if (!response.ok) throw new Error("Inbox request failed");
      const page = await response.json();
      if (controller !== current) return;
      const rows = page.messages.map(render);
      if (reset) messages.replaceChildren(...rows);
      else messages.append(...rows);
      cursor = page.next_cursor;
      more.hidden = !cursor;
      status.textContent = messages.children.length ? "" : "Henüz gelen WhatsApp mesajı yok.";
    } catch {
      if (controller === current && !current.signal.aborted) {
        status.textContent = "WhatsApp mesajları yüklenemedi. Yeniden deneyin.";
      }
    } finally {
      if (controller === current) {
        refresh.disabled = false;
        more.disabled = false;
      }
    }
  }

  refresh.addEventListener("click", () => load(true));
  more.addEventListener("click", () => load(false));
  window.addEventListener("message", (event) => {
    if (event.source === window.parent && event.origin === location.origin &&
        event.data?.type === "konak-erp-refresh-whatsapp") load(true);
  });
  load(true);
})();
