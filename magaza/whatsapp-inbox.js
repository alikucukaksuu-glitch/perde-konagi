(() => {
  "use strict";

  const org = new URLSearchParams(location.search).get("org");
  const element = (id) => document.getElementById(id);
  const status = element("status");
  const list = element("threads");
  const search = element("thread-search");
  const transcript = element("messages");
  const more = element("more");
  const older = element("older");
  const refresh = element("refresh");
  const historyStatus = element("history-status");
  const replyForm = element("reply-form");
  const replyText = element("reply-text");
  const replySubmit = element("reply-submit");
  const replyStatus = element("reply-status");
  const windowStatus = element("window-status");
  const quickReply = element("quick-reply");
  const title = element("conversation-title");
  const tabs = [...document.querySelectorAll("[data-bucket]")];
  const formatter = new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul",
  });
  const mediaNames = {
    image: "Görsel", video: "Video", audio: "Ses", document: "Belge",
    location: "Konum", contacts: "Kişi kartı", sticker: "Çıkartma",
    reaction: "Tepki", interactive: "Etkileşimli yanıt",
  };

  let bucket = "0850";
  let contact = null;
  let listCursor = null;
  let messageCursor = null;
  let listController;
  let threadController;
  let messages = [];
  let replies = [];
  const presets = {
    greeting: "Merhaba, hoş geldiniz. Size nasıl yardımcı olabiliriz?",
    measurement: "Perdenizin en ve boy ölçüsünü santimetre olarak paylaşabilir misiniz?",
    order: "Siparişinizi kontrol edebilmemiz için sipariş numaranızı paylaşabilir misiniz?",
    checking: "Talebinizi kontrol ediyoruz. Size bilgi vereceğiz.",
    thanks: "Bizi tercih ettiğiniz için teşekkür ederiz."
  };
  quickReply.addEventListener("change", () => {
    const preset = presets[quickReply.value];
    quickReply.value = "";
    if (!preset || replyForm.hidden || replyText.disabled) return;
    const draft = replyText.value.trim();
    const next = draft ? draft + "\n" + preset : preset;
    if (next.length > 4096) { replyStatus.textContent = "Hazır yanıt eklenemedi: mesaj sınırı 4096 karakter."; return; }
    replyText.value = next;
    replyText.focus();
  });

  function updateReplyWindow() {
    if (!contact || bucket === "pending") { windowStatus.textContent = ""; return; }
    const now = Date.now();
    const inbound = messages.filter(m => m.direction === "inbound").map(m => Date.parse(m.at)).filter(t => Number.isFinite(t) && t <= now);
    if (!inbound.length) { windowStatus.textContent = "Yanıt süresi: yüklenen kayıtlarda gelen mesaj yok."; return; }
    const remaining = Math.max(0, Math.max(...inbound) + 86400000 - now);
    const minutes = Math.ceil(remaining / 60000);
    const hours = Math.floor(minutes / 60);
    windowStatus.textContent = remaining > 0 ? `Yüklenen mesajlara göre yanıt süresi: ${hours} sa ${minutes % 60} dk kaldı. Gönderim yetkisi ayrıca kontrol edilir.` : "Yüklenen mesajlara göre 24 saatlik yanıt süresi doldu.";
  }
  setInterval(updateReplyWindow, 30000);


  const customerPanel=element("customer-context");
  const customerBody=element("customer-context-body");

  function orderPhoneKey(value){
    const n=String(value??"").replace(/[^0-9]/g,"");
    if(/^90[0-9]{10}$/.test(n))return n;
    if(/^0090[0-9]{10}$/.test(n))return n.slice(2);
    if(/^0[0-9]{10}$/.test(n))return "9"+n;
    if(/^[0-9]{10}$/.test(n))return "90"+n;
    return "";
  }
  async function openMatchedOrderPdf(orderNumber,expectedName,selectedContact,selectedBucket,button,notice){
    if(!/^[0-9]+$/.test(String(orderNumber))||!/^90[0-9]{10}$/.test(selectedContact)||!["0850","0501"].includes(selectedBucket)||contact!==selectedContact||bucket!==selectedBucket)return;
    const current=threadController;
    const tab=window.open("about:blank","_blank");
    if(!tab){notice.textContent="Açılır pencereye izin verin.";return;}
    try{tab.opener=null;}catch{}
    button.disabled=true;notice.textContent="Sipariş eşleşmesi doğrulanıyor…";
    try{
      const client=window.parent.__konakErpClient;
      const session=(await client.auth.getSession()).data?.session;
      if(!session?.user?.id)throw new Error("Oturum gerekli.");
      const member=await client.from("erp_members").select("role").eq("organization_id",org).eq("user_id",session.user.id).maybeSingle();
      if(member.error||member.data?.role!=="owner")throw new Error("Şirket sahibi yetkisi gerekli.");
      const result=await client.from("erp_orders").select("id,order_number,customer_name,customer_phone,status,order_type").eq("organization_id",org).eq("order_number",String(orderNumber)).limit(2);
      const rows=result.data;
      if(result.error||!Array.isArray(rows)||rows.length!==1)throw new Error("Sipariş benzersiz olarak doğrulanamadı.");
      const o=rows[0],name=v=>String(v??"").trim().toLocaleLowerCase("tr-TR");
      if(!name(expectedName)||name(o.customer_name)!==name(expectedName)||orderPhoneKey(o.customer_phone)!==selectedContact||String(o.order_number)!==String(orderNumber)||["cancelled","voided"].includes(o.status)||o.order_type!=="new")throw new Error("Sipariş, müşteri veya telefon eşleşmedi; form açılmadı.");
      if(current?.signal.aborted||contact!==selectedContact||bucket!==selectedBucket)throw new Error("Sohbet değişti; tekrar seçin.");
      if(!/^[0-9a-f-]{36}$/i.test(o.id))throw new Error("Geçersiz sipariş kimliği.");
      const url=new URL("./print.html",location.href);
      url.searchParams.set("type","a4");url.searchParams.set("org",org);url.searchParams.set("id",o.id);
      url.searchParams.set("wa_order","1");
      url.hash=new URLSearchParams({wa_bucket:selectedBucket,wa_contact:selectedContact}).toString();
      tab.location.replace(url.href);notice.textContent="Müşteri formu yeni sekmede açıldı.";
    }catch(error){try{tab.close()}catch{}notice.textContent=error.message||"Form açılamadı.";}
    finally{button.disabled=false;}
  }

  function renderCustomerContext(data){
    customerBody.replaceChildren();customerPanel.hidden=!data;customerPanel.open=false;
    if(!data)return;
    function add(parent,tag,value){const n=document.createElement(tag);n.textContent=String(value??"");parent.append(n);return n;}
    const messages={not_found:"Bu telefon numarasıyla ERP müşteri kaydı bulunamadı.",ambiguous:"Birden fazla müşteri eşleşti. Otomatik seçim yapılmadı.",unverified:"Telefon veya WhatsApp hattı doğrulanmadığı için müşteri bilgisi gösterilmiyor."};
    if(data.state!=="matched"){add(customerBody,"p",Object.hasOwn(messages,data.state)?messages[data.state]:"Müşteri eşleşmesi doğrulanamadı.");return;}
    add(customerBody,"strong",data.name||"İsim bilgisi yok");
    add(customerBody,"small","Telefon numarası eşleşmesi • Kimliği ve siparişi ayrıca doğrulayın.");
    const orders=Array.isArray(data.orders)?data.orders:[];
    if(!orders.length){add(customerBody,"p","Aynı telefon ve isimle eşleşen sipariş bulunamadı.");return;}
    add(customerBody,"strong","Eşleşen son siparişler (en fazla 10)");
    for(const order of orders){
      const row=document.createElement("div");row.className="wa-crm-order";
      add(row,"strong","Sipariş #"+String(order.number??"—"));
      add(row,"p",[order.type,order.status].filter(Boolean).join(" · ")||"Durum bilgisi yok");
      if(order.delivery_date)add(row,"p","Teslim tarihi: "+order.delivery_date);
      if(order.created_at)add(row,"small","Kayıt: "+timeLabel(order.created_at));
      if(["0850","0501"].includes(bucket)&&/^90[0-9]{10}$/.test(contact||"")&&/^[0-9]+$/.test(String(order.number))&&!["cancelled","voided"].includes(order.status)&&order.type==="new"){
        const selectedContact=contact,selectedBucket=bucket;
        const button=add(row,"button","A4 sipariş formunu aç");button.type="button";
        const notice=add(row,"small","");notice.setAttribute("role","status");
        button.addEventListener("click",()=>openMatchedOrderPdf(order.number,data.name,selectedContact,selectedBucket,button,notice));
      }
      customerBody.append(row);
    }
  }


  const markRead=element("mark-read"),readStatus=element("read-status"),unreadSummary=element("unread-summary");
  let unreadCounts={},unreadTotals={},unreadGeneration=0,markBusy=false;
  const tabLabels=new Map(tabs.map(t=>[t,t.textContent]));
  function badgeCount(value){return Number.isSafeInteger(Number(value))&&Number(value)>0?Number(value):0;}
  function loadedInboundIds(){return [...new Set(messages.filter(m=>m.direction==="inbound"&&typeof m.id==="string"&&/^[0-9]{1,19}$/.test(m.id)).map(m=>m.id))];}
  function renderUnread(){
    for(const tab of tabs){
      tab.textContent=tabLabels.get(tab);
      const n=badgeCount(unreadTotals[tab.dataset.bucket]);
      if(n){const badge=document.createElement("span");badge.className="wa-unread-badge";badge.textContent=String(n);tab.append(badge);}
    }
    for(const button of list.querySelectorAll("button")){
      const old=button.querySelector(".wa-unread-badge");if(old)old.remove();
      const n=badgeCount(Object.hasOwn(unreadCounts,button.dataset.contact)?unreadCounts[button.dataset.contact]:0);
      if(n){const badge=document.createElement("span");badge.className="wa-unread-badge";badge.textContent=n+" yeni";button.append(badge);}
    }
    const count=badgeCount(unreadTotals[bucket]);
    unreadSummary.textContent=Object.hasOwn(unreadTotals,bucket)?count+" okunmamış gelen mesaj · Kişisel ERP sayacınız":"";
    markRead.hidden=!contact||!loadedInboundIds().length;
    markRead.disabled=markBusy||markRead.hidden||!badgeCount(Object.hasOwn(unreadCounts,contact)?unreadCounts[contact]:0);
  }
  async function unreadRequest(selectedBucket,body,signal){
    const auth=window.parent.__konakErpClient?.auth;
    const session=auth&&(await auth.getSession()).data?.session;
    if(!org||!session?.access_token)throw new Error("auth");
    const url=new URL("https://rwylhxrtggsicieuyjrm.supabase.co/functions/v1/konak-whatsapp-unread");
    url.searchParams.set("org",org);url.searchParams.set("bucket",selectedBucket);
    const res=await fetch(url,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+session.access_token,...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined,cache:"no-store",redirect:"error",signal:signal?AbortSignal.any([signal,AbortSignal.timeout(12000)]):AbortSignal.timeout(12000)});
    if(!res.ok)throw new Error(res.status===401||res.status===403?"auth":"unread");
    return res.json();
  }
  async function loadUnread(){
    if(markBusy)return;
    const generation=++unreadGeneration,selectedBucket=bucket;
    try{
      const data=await unreadRequest(selectedBucket);
      if(generation!==unreadGeneration||selectedBucket!==bucket)return;
      unreadCounts=data.counts||{};unreadTotals=data.totals||{};renderUnread();
    }catch{
      if(generation!==unreadGeneration||selectedBucket!==bucket)return;
      unreadCounts={};unreadTotals={};renderUnread();unreadSummary.textContent="Okunmamış sayacı şu anda alınamadı.";
    }
  }
  markRead.addEventListener("click",async()=>{
    if(!contact||markBusy||markRead.disabled)return;
    const selected=contact,selectedBucket=bucket,current=threadController,ids=loadedInboundIds();
    if(!current||!ids.length)return;
    markBusy=true;++unreadGeneration;renderUnread();readStatus.textContent="Okundu kaydediliyor…";
    let changed=0;
    try{
      for(let i=0;i<ids.length;i+=50){
        if(current.signal.aborted)return;
        const data=await unreadRequest(selectedBucket,{contact:selected,sequences:ids.slice(i,i+50)},current.signal);
        changed+=badgeCount(data.marked);
      }
      if(!current.signal.aborted&&contact===selected&&bucket===selectedBucket)readStatus.textContent=changed+" gelen mesaj ERP'de okundu işaretlendi.";
    }catch{if(!current.signal.aborted)readStatus.textContent="Okundu işlemi tamamen doğrulanamadı; sayaç yeniden alınacak.";}
    finally{markBusy=false;renderUnread();void loadUnread();}
  });
  setInterval(()=>{if(document.visibilityState==="visible")void loadUnread();},20000);
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")void loadUnread();});

  const mediaForm = element("media-form"), mediaFile = element("media-file"), mediaSubmit = element("media-submit"), mediaStatus = element("media-status");
  const mediaLimits = {"image/jpeg":5000000,"image/png":5000000,"video/mp4":16000000,"application/pdf":16000000};
  let mediaBusy = false;
  function fileIsValid(file) {
    return !!file && Object.hasOwn(mediaLimits,file.type) && file.size>0 && file.size<=mediaLimits[file.type];
  }
  mediaFile.addEventListener("change", () => {
    const file = mediaFile.files[0];
    mediaSubmit.disabled = mediaBusy || !fileIsValid(file);
    mediaStatus.textContent = !file ? "" : fileIsValid(file) ? "Seçildi: "+file.name : "Dosya türü veya boyutu uygun değil.";
  });
  async function mediaRequest(current,selected,selectedBucket,form) {
    const session=(await window.parent.__konakErpClient?.auth?.getSession())?.data?.session;
    if(!org||!session?.access_token)throw new Error("auth");
    const url=new URL("https://rwylhxrtggsicieuyjrm.supabase.co/functions/v1/konak-whatsapp-media");
    url.searchParams.set("org",org);url.searchParams.set("bucket",selectedBucket);url.searchParams.set("contact",selected);
    const response=await fetch(url,{method:form?"POST":"GET",headers:{Authorization:"Bearer "+session.access_token},body:form,cache:"no-store",redirect:"error",signal:AbortSignal.any([current.signal,AbortSignal.timeout(form?60000:12000)])});
    if(!response.ok)throw new Error("media_request");return response.json();
  }
  async function checkMedia(current,selected,selectedBucket) {
    try{
      const data=await mediaRequest(current,selected,selectedBucket);
      if(current.signal.aborted)return;
      mediaForm.hidden=data.state!=="ready";
      mediaStatus.textContent=data.state==="ready"?"":data.state==="rate_unverified"?"Dosya gönderimi için ücret doğrulaması gerekiyor.":"Dosya gönderimi test aşamasında; henüz açık değil.";
    }catch{if(!current.signal.aborted)mediaStatus.textContent="Dosya gönderimi henüz etkin değil.";}
  }
  mediaForm.addEventListener("submit",async event=>{
    event.preventDefault();
    const current=threadController,selected=contact,selectedBucket=bucket,file=mediaFile.files[0];
    if(!current||!selected||mediaBusy||mediaForm.hidden||replySubmit.disabled||!fileIsValid(file))return;
    if(!window.confirm(selectedBucket+" hattından "+selected+" numarasına "+file.name+" gönderilsin mi?"))return;
    mediaBusy=true;mediaFile.disabled=mediaSubmit.disabled=replySubmit.disabled=true;
    mediaStatus.textContent="Dosya Netgsm'e iletiliyor…";
    const form=new FormData();form.set("file",file);form.set("id",crypto.randomUUID());
    let canRetry=false;
    try{
      const result=await mediaRequest(current,selected,selectedBucket,form);
      if(current.signal.aborted)return;
      if(result.state==="accepted"){mediaFile.value="";mediaStatus.textContent="Netgsm dosyayı kabul etti. Teslim durumu ayrıca doğrulanacak.";canRetry=true;}
      else if(result.state==="rejected"){mediaStatus.textContent="Netgsm dosyayı reddetti. Gönderim gerçekleşmedi.";canRetry=true;}
      else if(["rate_unverified","window_closed","unsupported","media_disabled"].includes(result.state)){mediaForm.hidden=true;mediaStatus.textContent="Dosya gönderim koşulları artık karşılanmıyor.";}
      else{mediaForm.hidden=true;mediaStatus.textContent="Gönderim sonucu belirsiz. Tekrar göndermeden önce sohbet geçmişini kontrol edin.";}
    }catch{if(!current.signal.aborted){mediaForm.hidden=true;mediaStatus.textContent="Gönderim sonucu doğrulanamadı. Tekrar göndermeden önce geçmişi kontrol edin.";}}
    finally{
      mediaBusy=false;
      if(!current.signal.aborted){mediaFile.disabled=false;replySubmit.disabled=false;mediaSubmit.disabled=!canRetry||!fileIsValid(mediaFile.files[0]);}
    }
  });


  function describe(message) {
    return message.body || mediaNames[message.type] || "WhatsApp bildirimi";
  }

  function timeLabel(value) {
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? formatter.format(timestamp) : "Saat bilgisi yok";
  }

  async function request(path, signal, options = {}) {
    const requestedBucket = bucket;
    const auth = window.parent.__konakErpClient?.auth;
    const session = auth && (await auth.getSession()).data?.session;
    if (!org || !session?.access_token) throw new Error("auth");
    const url = new URL("https://rwylhxrtggsicieuyjrm.supabase.co/functions/v1/konak-whatsapp-erp/" + path);
    const params = { org, bucket: requestedBucket, contact: options.contact, before: options.before, id: options.id };
    for (const [key, value] of Object.entries(params)) {
      if (value != null) url.searchParams.set(key, value);
    }
    const response = await fetch(url, {
      method: options.method || "GET",
      headers: {
        Authorization: "Bearer " + session.access_token,
        ...(options.body ? { "Content-Type": "application/json" } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store", redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    });
    if (response.status === 401 || response.status === 403) throw new Error("auth");
    if (!response.ok) throw new Error("request");
    return response.json();
  }

  function updateSelection() {
    for (const button of list.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.dataset.contact === contact));
    }
  }

  function filterThreads() {
    const query = search.value.trim().toLocaleLowerCase("tr-TR");
    for (const row of list.children) {
      row.hidden = Boolean(query) && !row.textContent.toLocaleLowerCase("tr-TR").includes(query);
    }
  }
  search.addEventListener("input", filterThreads);

  function threadRow(thread) {
    const row = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.contact = thread.contact;
    const head = document.createElement("span");
    head.className = "wa-message-meta";
    const sender = document.createElement("strong");
    sender.textContent = thread.contact;
    const count = document.createElement("span");
    count.textContent = thread.count + " mesaj";
    head.append(sender, count);
    const preview = document.createElement("span");
    preview.className = "wa-preview";
    preview.textContent = (thread.direction === "outbound" ? "Siz: " : "") + describe(thread);
    const time = document.createElement("small");
    time.textContent = timeLabel(thread.at);
    button.append(head, preview, time);
    button.addEventListener("click", () => openThread(thread.contact));
    row.append(button);
    return row;
  }

  function renderMessages() {
    const all = new Map();
    for (const message of [...replies, ...messages]) {
      const key = message.direction + ":" + (message.wamid || message.id);
      const previous = all.get(key);
      all.set(key, { ...previous, ...message, delivery_status: message.delivery_status || previous?.delivery_status });
    }
    const rows = [...all.values()].sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0));
    const atBottom = transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 80;
    transcript.replaceChildren(...rows.map((message) => {
      const row = document.createElement("li");
      row.className = message.direction === "outbound" ? "wa-outbound" : "wa-inbound";
      const meta = document.createElement("div");
      meta.className = "wa-message-meta";
      const sender = document.createElement("strong");
      sender.textContent = message.direction === "outbound" ? "Siz" : "Müşteri";
      const time = document.createElement("time");
      if (message.at) time.dateTime = message.at;
      time.textContent = timeLabel(message.at);
      const body = document.createElement("p");
      body.textContent = describe(message);
      meta.append(sender, time);
      row.append(meta, body);
      if (message.direction === "outbound") {
        const labels = { sending: "Gönderiliyor", sent: "✓ Gönderildi", delivered: "✓✓ İletildi", read: "✓✓ Okundu", failed: "Gönderilemedi" };
        const delivery = document.createElement("small");
        const state = Object.hasOwn(labels, message.delivery_status) ? message.delivery_status : "unknown";
        delivery.className = "wa-delivery wa-delivery-" + state;
        delivery.textContent = labels[state] || "Durum bilinmiyor";
        row.append(delivery);
      }
      return row;
    }));
    if (atBottom) transcript.scrollTop = transcript.scrollHeight;
    updateReplyWindow();
    renderUnread();
  }

  function providerDate(message) {
    if (/^\d{10}$/.test(message.timestamp || "")) {
      return new Date(Number(message.timestamp) * 1000).toISOString();
    }
    const value = message.timestamp || message.created_at || message.date || "";
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2}:\d{2})$/);
    if (match) return match[1] + "-" + match[3] + "-" + match[2] + "T" + match[4] + "+03:00";
    return Number.isFinite(Date.parse(value)) ? value : null;
  }

  async function loadHistory(current, selected) {
    if (bucket === "pending") return;
    historyStatus.textContent = "Netgsm cevapları kontrol ediliyor…";
    try {
      let data = await request("thread-history", current.signal, { contact: selected, method: "POST" });
      for (let attempt = 0; data.state === "pending" && attempt < 10; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1100));
        if (current.signal.aborted) return;
        data = await request("thread-history", current.signal, { contact: selected });
      }
      if (current.signal.aborted) return;
      if (data.state !== "ready") throw new Error("history");
      replies = data.replies.map((message) => ({ ...message, at: providerDate(message) }));
      renderMessages();
      historyStatus.textContent = replies.length ? "" : "Netgsm’in yakın geçmişinde cevap bulunamadı.";
    } catch {
      if (!current.signal.aborted) historyStatus.textContent = "Netgsm cevap geçmişi şu anda görüntülenemiyor.";
    }
  }

  async function loadReplyAvailability(current, selected) {
    if (bucket === "pending") {
      replyStatus.textContent = "Alıcı hat doğrulanmadan mesaj gönderilemez.";
      return;
    }
    replyStatus.textContent = "Manuel cevap durumu kontrol ediliyor…";
    try {
      const data = await request("manual-reply", current.signal, { contact: selected });
      if (current.signal.aborted) return;
      replyForm.hidden = data.state !== "ready";
      if(data.state==="ready")void checkMedia(current,selected,bucket);
      replyStatus.textContent = ({
        rate_unverified: "Manuel gönderim kapalı. Bu hattın Netgsm servis ücreti doğrulanmayı bekliyor.",
        window_closed: "Manuel cevap için müşterinin son 24 saat içinde bu hatta yazmış olması gerekiyor.",
        unsupported: "Bu sohbette manuel cevap kullanılamıyor.",
        ready: "Manuel yanıt gönderilebilir. Göndermeden önce 24 saatlik süre sunucuda yeniden kontrol edilir.",
      })[data.state] ?? "Manuel cevap şu anda kullanılamıyor.";
    } catch (error) {
      if (!current.signal.aborted) replyStatus.textContent = error.message === "auth"
        ? "Bu WhatsApp hattında manuel mesaj gönderme yetkiniz yok."
        : "Manuel cevap durumu kontrol edilemedi.";
    }
  }

  replyForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const current = threadController;
    const selected = contact;
    const body = replyText.value.trim();
    if (!current || !selected || !body || replySubmit.disabled || mediaBusy) return;
    const id = crypto.randomUUID();
    replySubmit.disabled = replyText.disabled = quickReply.disabled = true;
    replyStatus.textContent = "Cevap Netgsm’e iletiliyor…";
    try {
      let data = await request("manual-reply", current.signal, { contact: selected, method: "POST", body: { id, body } });
      for (let attempt = 0; data.state === "pending" && attempt < 20; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        if (current.signal.aborted) return;
        data = await request("manual-reply", current.signal, { contact: selected, id });
      }
      if (current.signal.aborted) return;
      if (data.state === "accepted") {
        replyText.value = "";
        replyStatus.textContent = "Netgsm cevabı kabul etti. Mesaj, gönderim kaydı geldiğinde sohbette görünecek.";
      } else if (data.state === "rejected") {
        replyStatus.textContent = "Netgsm cevabı reddetti.";
      } else if (data.state === "window_closed" || data.state === "rate_unverified") {
        await loadReplyAvailability(current, selected);
      } else {
        replyForm.hidden = true;
        replyStatus.textContent = "Gönderim sonucu belirsiz. Tekrar göndermeden önce sohbet geçmişini kontrol edin.";
      }
    } catch {
      if (!current.signal.aborted) {
        replyForm.hidden = true;
        replyStatus.textContent = "Gönderim sonucu doğrulanamadı. Tekrar göndermeden önce sohbet geçmişini kontrol edin.";
      }
    } finally {
      if (!current.signal.aborted) replySubmit.disabled = replyText.disabled = quickReply.disabled = false;
    }
  });



  function resetThread() {
    threadController?.abort();
    contact = null;
    mediaForm.hidden=true;mediaFile.value="";mediaFile.disabled=false;mediaSubmit.disabled=true;mediaStatus.textContent="";
    renderCustomerContext(null);
    messages = [];
    readStatus.textContent="";renderUnread();
    replies = [];
    messageCursor = null;
    transcript.replaceChildren();
    title.textContent = "Bir sohbet seçin";
    historyStatus.textContent = "";
    older.hidden = true;
    replyForm.hidden = true;
    replyText.value = "";
    replySubmit.disabled = replyText.disabled = quickReply.disabled = false;
    quickReply.value = "";
    windowStatus.textContent = "";
    replyStatus.textContent = "";
    updateSelection();
  }

  async function openThread(selected, append = false) {
    if(mediaBusy&&!append)return;
    if (!append) {
      resetThread();
      contact = selected;
      title.textContent = selected;
      updateSelection();
      threadController = new AbortController();
    }
    const current = threadController;
    older.disabled = true;
    try {
      const page = await request("thread", current.signal, {
        contact: selected, before: append ? messageCursor : null,
      });
      if (current.signal.aborted) return;
      messages = [...messages, ...page.messages.slice().reverse()];
      messageCursor = page.next_cursor;
      older.hidden = !messageCursor;
      renderMessages();
      if (!append) {
        renderCustomerContext(page.customer_context);
        void loadHistory(current, selected);
        void loadReplyAvailability(current, selected);
      }
    } catch {
      if (!current.signal.aborted) {
        if (!append) resetThread();
        historyStatus.textContent = "Sohbet yüklenemedi. Yeniden deneyin.";
      }
    } finally {
      if (threadController === current) older.disabled = false;
    }
  }

  async function loadList(append = false) {
    listController?.abort();
    const current = new AbortController();
    listController = current;
    status.textContent = "Sohbetler yükleniyor…";
    refresh.disabled = more.disabled = true;
    try {
      const page = await request("threads", current.signal, { before: append ? listCursor : null });
      if (current.signal.aborted) return;
      const rows = page.threads.map(threadRow);
      if (append) list.append(...rows);
      else list.replaceChildren(...rows);
      listCursor = page.next_cursor;
      more.hidden = !listCursor;
      updateSelection();
      filterThreads();
      renderUnread();void loadUnread();
      status.textContent = list.children.length
        ? (bucket === "pending" ? "Bu sohbetlerin alıcı hattı henüz doğrulanmadı." : "")
        : "Bu kutuda sohbet yok.";
    } catch (error) {
      if (current.signal.aborted) return;
      if (error.message === "auth") {
        list.replaceChildren();
        ++unreadGeneration;unreadCounts={};unreadTotals={};unreadSummary.textContent="";
        resetThread();
        more.hidden = true;
        status.textContent = "WhatsApp gelen kutusunu yetkili KONAK ERP oturumunuzdan açın.";
      } else {
        status.textContent = "Sohbetler yüklenemedi. Yeniden deneyin.";
      }
    } finally {
      if (!current.signal.aborted) refresh.disabled = more.disabled = false;
    }
  }

  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      if (mediaBusy || bucket === tab.dataset.bucket) return;
      bucket = tab.dataset.bucket;
      ++unreadGeneration;unreadCounts={};
      search.value = "";
      listCursor = null;
      list.replaceChildren();
      more.hidden = true;
      resetThread();
      for (const item of tabs) item.setAttribute("aria-pressed", String(item === tab));
      void loadList();
    });
  }

  function reload() {
    if (contact && !markBusy && !mediaBusy && !mediaFile.value && !replySubmit.disabled && !replyText.value.trim()) void openThread(contact);
    void loadList();
  }

  refresh.addEventListener("click", reload);
  more.addEventListener("click", () => loadList(true));
  older.addEventListener("click", () => openThread(contact, true));
  window.addEventListener("message", (event) => {
    if (event.source === window.parent && event.origin === location.origin &&
        event.data?.type === "konak-erp-refresh-whatsapp") reload();
  });
  void loadList();
})();
