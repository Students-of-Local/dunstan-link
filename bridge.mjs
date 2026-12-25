import {createConnection} from 'node:net'
import {blood} from './blood.mjs'
import {ipp} from './ipp.mjs'
import {pipeline} from 'node:stream/promises'
import {createWriteStream} from 'node:fs'



import {once} from 'node:events'
let SerialPort
async function serial(){
 try{SerialPort??=(await import('serialport')).SerialPort;return SerialPort}
 catch{throw Error('Serial driver unavailable. Install serialport on a supported host.')}
}
function check(x,m){if(!x)throw Error(m)}
function plan(d,op,value=''){
 check(!/[\r\n\0]/.test(d.profile+op+value),'One line per command')
 const r=JSON.parse(blood(d.profile,op,value))
 check(r.method!=='ERROR',r.body)
 return r
}
let stream,lines=[],active='',deviceError=''
const identity=d=>JSON.stringify([d.profile,d.link,d.address,d.baud])
function close(){
 const old=stream;stream=null;active='';lines=[];deviceError=''
 if(SerialPort && old instanceof SerialPort){if(old.isOpen)old.close()}
 else if(old instanceof WebSocket)old.close()
 else old?.destroy()
}
async function connect(d){
 close()
 const log=s=>{lines.push(String(s).slice(0,65536));if(lines.length>150)lines.shift()}
 let ready
 if(d.link==='serial'){
  await serial()
  stream=new SerialPort({path:d.address,baudRate:Number(d.baud)})
  ready=once(stream,'open')
 }else if(d.link==='tcp'){
  const endpoint=new URL('tcp://'+d.address)
  const host=endpoint.hostname.replace(/^\[|\]$/g,''),port=endpoint.port
  stream=createConnection({host,port:Number(port)})
  ready=once(stream,'connect')
 }else if(d.link==='ws'){
  stream=new WebSocket(d.address)
  stream.onmessage=e=>{if(stream===id)log(e.data)}
  ready=new Promise((ok,no)=>{stream.onopen=ok;stream.onerror=()=>no(Error('WebSocket failed'))})
 }else throw Error('Choose a transport')
 const id=stream
 const lost=e=>{if(stream===id){deviceError=e?.message||'Connection closed';active=''}}
 if(d.link!=='ws'){id.on('data',b=>{if(stream===id)log(b)});id.on('error',lost);id.on('close',lost)}
 else id.onclose=lost
 try{await Promise.race([ready,new Promise((_,no)=>setTimeout(()=>no(Error('Connection timed out')),6000).unref())]);check(id===stream,'Connection changed');active=identity(d);return {connected:true}}
 catch(e){if(id===stream)close();throw e}
}
async function operate({d,op,value='',confirm=false,preview=false},file){
 if(op==='ports')return (await (await serial()).list()).map(x=>({path:x.path,name:x.friendlyName||x.path}))
 if(op==='disconnect'){close();return true}
 if(op==='connect')return connect(d)
 if(op==='poll'){check(active===identity(d),deviceError||'Disconnected');return lines.splice(0)}
 const r=plan(d,op,value)
 if(['download','info','delete'].includes(op)){
  check(value&&!value.includes('\\')&&value.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Use a relative file path')
  r.path+=value.split('/').map(encodeURIComponent).join('/')
 }
 if(preview)return r
 check(!r.confirm||confirm===true,'Confirmation required')
 if(r.method==='IPP')return ipp(d,r,file)
 if(r.method==='BINARY'){
  check(active===identity(d),'Connect first')
  await pipeline(file.stream(),stream)
  return {sentBytes:file.size}
 }
 if(r.method==='WRITE'){
  check(active===identity(d),'Connect first')
  if(d.link==='ws')stream.send(r.body)
  else await new Promise((ok,no)=>stream.write(r.body,e=>e?no(e):ok()))
  return {sent:r.body}
 }
 check(d.link==='http','Wrong transport')
 const url=new URL(d.address)
 check(['http:','https:'].includes(url.protocol),'Use http:// or https://')
 const headers={}
 if(d.key)headers['X-Api-Key']=d.key
 let body=r.body||undefined
 if(op==='upload'){
  check(file&&/^[^/\\]+\.gcode$/i.test(value),'Select a sliced .gcode file')
  const existing=await operate({d,op:'files'})
  check(!(existing.files||existing).some(x=>x.path===value||x.name===value),'File already exists')
  body=new FormData();body.set('file',file,value)
 }else if(body)headers['Content-Type']='application/json'
 const resp=await fetch(d.address.replace(/\/$/,'')+r.path,{method:r.method,headers,body,redirect:'error',signal:AbortSignal.timeout(r.confirm?120000:6000)})
 if(op==='download'&&resp.ok){
  check(file,'Provide a local output path')
  await pipeline(resp.body,createWriteStream(file,{flags:'wx'}))
  return {saved:file}
 }
 const raw=await resp.text()
 check(resp.ok,'HTTP '+resp.status+' '+raw.slice(0,180))
 const data=raw?JSON.parse(raw):{ok:true}
 check(!data.error,JSON.stringify(data.error))
 return data.result??data
}


export {operate,close,plan}
