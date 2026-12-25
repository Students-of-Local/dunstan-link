import {randomInt} from 'node:crypto'
function int(n,size=4){const b=Buffer.alloc(size);b.writeUIntBE(n,0,size);return b}
function field(tag,name,value){
 const k=Buffer.from(name),v=Buffer.from(value)
 return Buffer.concat([int(tag,1),int(k.length,2),k,int(v.length,2),v])
}
export function decode(b,id){
 if(b.length<9||b.readUInt32BE(4)!==id)throw Error('Invalid IPP response')
 const status=b.readUInt16BE(2),groups=[]
 let g,key,i=8
 while(i<b.length){
  const tag=b[i++]
  if(tag===3){
   if(status>=256)throw Error('IPP 0x'+status.toString(16)+' '+(groups[0]?.['status-message']||''))
   return {status,groups}
  }
  if(tag<16){g=Object.create(null);groups.push(g);key='';continue}
  const n=b.readUInt16BE(i);i+=2
  if(n)key=b.toString('utf8',i,i+n)
  i+=n
  const len=b.readUInt16BE(i);i+=2
  if(i+len>b.length||!g||!key)throw Error('Malformed IPP attribute')
  const v=b.subarray(i,i+len);i+=len
  const val=(tag===33||tag===35)&&len===4?v.readInt32BE():tag===34?!!v[0]:tag>=64?v.toString():v.toString('hex')
  if(key in g)g[key]=[].concat(g[key],val)
  else g[key]=val
 }
 throw Error('Truncated IPP response')
}
export async function ipp(d,r,file){
 const u=new URL(d.address),id=randomInt(1,2147483647),op=Number(r.path)
 const url=(u.protocol==='ipps:'?'https':'http')+'://'+u.hostname+':'+(u.port||631)+u.pathname
 const parts=[Buffer.from([1,1]),int(op,2),int(id),Buffer.from([1]),
 field(71,'attributes-charset','utf-8'),field(72,'attributes-natural-language','en'),field(69,'printer-uri',d.address)]
 if(op===8)parts.push(field(33,'job-id',int(Number(r.body))))
 if(op===2){
  const fmt=d.format||({pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',txt:'text/plain',pwg:'image/pwg-raster'})[r.body.split('.').pop().toLowerCase()]
  if(!fmt)throw Error('Use --format with a printer-supported MIME type')
  parts.push(field(66,'job-name',r.body),field(73,'document-format',fmt))
 }
 if(op===11||op===10){
  const attrs=op===11?['printer-name','printer-make-and-model','printer-state','printer-state-reasons','printer-is-accepting-jobs','document-format-supported','queued-job-count']:['job-id','job-name','job-state','job-state-reasons']
  attrs.forEach((v,i)=>parts.push(field(68,i?'':'requested-attributes',v)))
 }
 parts.push(Buffer.from([3]))
 if(op===2)parts.push(file)
 const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/ipp'},body:new Blob(parts),redirect:'error',signal:AbortSignal.timeout(op===2?120000:10000)})
 if(!res.ok)throw Error('HTTP '+res.status)
 return decode(Buffer.from(await res.arrayBuffer()),id)
}
