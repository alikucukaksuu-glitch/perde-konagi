// Shared validation for browser and server. No uploads, no network access.
export const mediaRules = Object.freeze({
  "image/jpeg": {kind:"image", limit:5_000_000, extension:"jpg"},
  "image/png": {kind:"image", limit:5_000_000, extension:"png"},
  "video/mp4": {kind:"video", limit:16_000_000, extension:"mp4"},
  "application/pdf": {kind:"document", limit:16_000_000, extension:"pdf"},
});
export async function validateMedia(file) {
  if (!file || typeof file.arrayBuffer!=="function" || !Object.hasOwn(mediaRules,file.type)) return {ok:false,error:"Yalnızca JPG, PNG, MP4 ve PDF destekleniyor."};
  const rule=mediaRules[file.type];
  if (!Number.isSafeInteger(file.size)||file.size<=0||file.size>rule.limit) return {ok:false,error:"Dosya boyutu izin verilen sınırı aşıyor veya dosya boş."};
  const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer());
  const match=(offset,signature)=>signature.every((x,i)=>bytes[offset+i]===x);
  const valid=file.type==="image/jpeg"?match(0,[255,216,255]):
    file.type==="image/png"?match(0,[137,80,78,71,13,10,26,10]):
    file.type==="video/mp4"?match(4,[102,116,121,112]):
    match(0,[37,80,68,70,45]);
  if (!valid) return {ok:false,error:"Dosya içeriği belirtilen dosya türüyle uyuşmuyor."};
  const stem=(String(file.name||"dosya").replace(/\.[^.]*$/,"").replace(/[^a-zA-Z0-9_-]/g,"_").slice(0,80)||"dosya");
  return {ok:true,kind:rule.kind,name:stem+"."+rule.extension};
}
