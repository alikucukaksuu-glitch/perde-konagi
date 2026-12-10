const labels = {
  fabric:'Kumaş (TL)', mechanism:'Mekanizma (TL)', labor:'İşçilik (TL)',
  packaging:'Ambalaj (TL)', shipping:'Kargo (TL)', other:'Diğer ürün maliyeti (TL)',
  commission:'Ödeme komisyonu (%)', vat:'Satış KDV oranı (%)'
};
const amount = value => value.toLocaleString('tr-TR',{style:'currency',currency:'TRY'});
export function estimate(gross,costs) {
  if (!Number.isFinite(gross) || gross<0 || Object.keys(labels).some(key=>!Number.isFinite(costs[key])||costs[key]<0)) return null;
  const net=gross/(1+costs.vat/100);
  const cost=['fabric','mechanism','labor','packaging','shipping','other'].reduce((sum,key)=>sum+costs[key],gross*costs.commission/100);
  const profit=net-cost;
  return {net,cost,profit,margin:net?profit/net*100:null};
}
export function mount(client) {
  const el=id=>document.getElementById(id);
  const picker=el('cost-product'),save=el('cost-save'),status=el('cost-status');
  let products=[],generation=0,revision=null;
  const fields={};
  const read=()=>Object.fromEntries(Object.entries(fields).filter(([,field])=>field.value!=='').map(([key,field])=>[key,field.valueAsNumber]));
  function render(){
    const product=products.find(p=>p.slug===picker.value);
    const summary=estimate(product?.price_per_sqm==null?NaN:Number(product.price_per_sqm),read());
    el('cost-result').textContent=summary?
      'KDV dahil satış '+amount(Number(product.price_per_sqm))+' · KDV hariç '+amount(summary.net)+' · Maliyet '+amount(summary.cost)+
      ' · Tahmini kâr '+amount(summary.profit)+(summary.margin===null?'':' · Marj %'+summary.margin.toFixed(2))+
      (summary.profit<0?' · Zararına satış':''):'Maliyet hesabı için eksik veri var.';
    save.disabled=revision===null||Object.values(fields).some(input=>!input.validity.valid);
  }
  for(const [key,text] of Object.entries(labels)){
    const label=document.createElement('label'),input=document.createElement('input');
    input.type='number';input.step='0.01';input.min='0';input.max=['commission','vat'].includes(key)?'100':'10000000';
    input.addEventListener('input',render);fields[key]=input;label.append(text+' ',input);el('cost-fields').append(label);
  }
  async function load(){
    const seq=++generation;revision=null;status.textContent='';
    for(const input of Object.values(fields)){input.value='';input.disabled=true;}
    render();if(!picker.value)return;
    const {data,error}=await client.rpc('shop_product_costs',{p_slug:picker.value});
    if(seq!==generation)return;
    if(error){status.textContent=error.message;return;}
    revision=data.revision;
    for(const [key,input] of Object.entries(fields)){input.value=data.costs?.[key]??'';input.disabled=false;}
    render();
  }
  picker.addEventListener('change',load);
  save.onclick=async()=>{
    if(save.disabled)return;
    const previous=revision,seq=generation, costs=read();revision=null;save.disabled=true;
    for(const input of Object.values(fields))input.disabled=true;
    const {data,error}=await client.rpc('shop_product_costs',{p_slug:picker.value,p_costs:costs,p_revision:previous});
    if(seq!==generation)return;
    revision=error?previous:data.revision;status.textContent=error?error.message:'Maliyet kaydedildi.';
    for(const input of Object.values(fields))input.disabled=false;
    render();
  };
  return {setProducts(next){
    const old=picker.value;products=next;
    picker.replaceChildren(...next.map(p=>new Option(p.title,p.slug)));
    if(next.some(p=>p.slug===old))picker.value=old;
    if(picker.value!==old)void load();else render();
  }};
}
