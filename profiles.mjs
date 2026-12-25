import {homedir} from 'node:os'
import {join} from 'node:path'
import {readFileSync,writeFileSync,existsSync,mkdirSync,renameSync} from 'node:fs'
export function check(b,m){if(!b)throw Error(m)}
export function positive(n,max=1e6){check(Number.isFinite(+n)&&+n>0&&+n<=max,'Invalid positive value: '+n);return +n}
export function device(name,profile,address,baud=115200){
 check(name&&profile&&address&&!/[\r\n\0]/.test(name+profile+address),'Expected NAME PROFILE ADDRESS')
 let link
 if(['moonraker','octoprint'].includes(profile))link='http'
 else if(profile==='ipp')link='ipp'
 else if(profile==='websocket')link='ws'
 else if(profile==='jetdirect'||['grbl','marlin','raw'].includes(profile)&&address.startsWith('tcp://'))link='tcp'
 else if(['grbl','marlin','raw'].includes(profile))link='serial'
 else throw Error('Unknown profile '+profile)
 if(link==='serial'){
  check(/^COM\d+$/i.test(address)||address.startsWith('/dev/'),'Expected COM number or /dev/ path')
  positive(baud,4000000)
 }else{
  const u=new URL(address)
  check(({http:['http:','https:'],ws:['ws:','wss:'],ipp:['ipp:','ipps:'],tcp:['tcp:']})[link].includes(u.protocol)&&u.hostname&&!u.username&&!u.password&&!u.hash&&!u.search,'Invalid endpoint or embedded credentials')
  if(link==='tcp')check(u.port&&!u.pathname,'Expected tcp://host:port')
 }
 return {name,profile,address,link,baud:+baud}
}
export function profiles(cmd,args,o){
 const dir=process.env.DSL_HOME||join(homedir(),'.config','dunstan-link')
 const prefs=join(dir,'machines.json')
 const config=existsSync(prefs)?JSON.parse(readFileSync(prefs,'utf8')):{devices:[]}
 const [a,b,c,e]=args,list=config.devices,lookup=n=>list.find(x=>x.name===n)
 if(cmd==='list')return config
 if(['add','use','remove'].includes(cmd)){
  check(!o['dry-run'],'Profile changes do not support --dry-run')
  if(cmd==='add'){
   check(!lookup(a)&&args.length<=4,'Duplicate name or too many arguments')
   list.push(device(a,b,c,e))
   if(!config.active)config.active=a
  }else{
   check(lookup(a)&&args.length===1,'Unknown device')
   if(cmd==='use')config.active=a
   else{check(o.yes,'Use --yes to remove a saved profile');list.splice(list.indexOf(lookup(a)),1);if(config.active===a)delete config.active}
  }
  mkdirSync(dir,{recursive:true,mode:0o700})
  const tmp=prefs+'.'+process.pid
  writeFileSync(tmp,JSON.stringify(config,null,2),{mode:0o600,flag:'wx'})
  renameSync(tmp,prefs)
  return config
 }
 const saved=lookup(o.device||config.active)
 check(!o.device||saved,'Unknown device')
 check(!o.device||(!o.address&&!o.profile&&!o.baud),'Choose saved device or direct connection')
 check(!!o.profile===!!o.address,'--profile and --address go together')
 const d=o.address?device('direct',o.profile,o.address,o.baud):saved&&device(saved.name,saved.profile,saved.address,saved.baud)
 check(d,'Use dsl add NAME PROFILE ADDRESS or --profile PROFILE --address ADDRESS')
 d.key=process.env.DSL_API_KEY;d.format=o.format
 if(d.link==='tcp')d.address=d.address.slice(6)
 if(cmd==='native'){
  check(d.profile==='moonraker','native expects a Creality Moonraker device')
  d.address='ws://'+new URL(d.address).hostname+':9999/';d.link='ws';d.profile='websocket'
 }
 return d
}

