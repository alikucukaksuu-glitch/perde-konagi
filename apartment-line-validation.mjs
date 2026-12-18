export function lineReady(line,detail){
 if(!line?.slug||!detail||detail.stock_qty===0||typeof line.room!=='string'||!line.room.trim()||line.room.trim().length>100)return false;
 const limits=detail.measurement_options||{};
 const valid=(value,min,max)=>{const n=Number(value);return Number.isInteger(n)&&n>0&&n>=(min??1)&&n<=(max??Infinity);};
 if(!valid(line.width,limits.min_width,limits.max_width)||!valid(line.height,limits.min_height,limits.max_height))return false;
 if(line.secondWidth!=null&&line.secondWidth!==''&&(!limits.collection_pricing?.double_panel||!valid(line.secondWidth,limits.min_width,limits.max_width)))return false;
 return true;
}
