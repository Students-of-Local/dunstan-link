#!/usr/bin/env node
import {parseArgs} from 'node:util'
import {createInterface} from 'node:readline'
import {openAsBlob,readFileSync,statSync} from 'node:fs'
import {basename} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {blood} from './blood.mjs'
import {operate,close,plan} from './bridge.mjs'
import {profiles,check,positive} from './profiles.mjs'

const settings={speed:200,accel:3000,flow:12,filament:1.75,density:1.24,width:250,depth:250,height:250,factor:1.25}
const options={}
for(const name of ['device','profile','address','baud','format','timeout',...Object.keys(settings)])options[name]={type:'string'}
for(const name of ['help','json','dry-run','yes','version'])options[name]={type:'boolean'}
let json=process.argv.includes('--json')
const output=x=>console.log(JSON.stringify(x,null,json?0:2))
function simulation(file,opts,optimize){
 const limits={...settings}
 for(const key of Object.keys(limits))limits[key]=positive(opts[key]??limits[key])
 check(file&&statSync(file).size<=64*1024**2,'Expected G-code file up to 64 MiB')
 const src=readFileSync(file,'utf8')
 check(!src.includes('\0'),'Binary input is unsupported')
 const start=performance.now()
 const report=JSON.parse(blood(JSON.stringify(limits),src))
 const warnings=[]
 if(!report.moves)warnings.push('No linear movement found')
 if(report.unsupported_arcs)warnings.push("Unsupported arcs reduced to chords")
 if(report.malformed||report.ignored)warnings.push('Some commands or motion parameters were not modeled')
 if(report.bounds_violations)warnings.push('Coordinates exceed the specified envelope')
 const result={limits,report,warnings,analysis_ms:+(performance.now()-start).toFixed(2)}
 if(optimize){
  const base=report.stop_each_move_s
  const sweep=[]
  for(const factor of [0.5,0.75,1,1.1,1.25,1.5,2,3,4]){
   const seconds=JSON.parse(blood(JSON.stringify({...limits,factor}),src)).scaled_stop_each_move_s
   sweep.push({factor,seconds})
  }
  const best=sweep.at(-1).seconds
  const knee=sweep.find(x=>x.seconds<=best*1.02)
  result.analysis_ms=+(performance.now()-start).toFixed(2)
  result.comparison={sweep,lowest_factor_within_2pct_of_best:knee.factor,factor:limits.factor,estimated_savings_s:base-report.scaled_stop_each_move_s,
   theoretical_max_savings_s:base-report.fastest_stop_each_move_s,
   flow_limited_moves:report.flow_limited,acceleration_limited_moves:report.accel_limited,
   model:'Independent XY arcs and linear segments, zero junction speed, no heating or dwell. No output G-code.'}
 }
 output(result)
}
async function main(){
 const {positionals:[cmd,...args],values:o}=parseArgs({options,allowPositionals:true})
 json=!!o.json
 const [a,b,c]=args
 if(o.version)return output({version:'0.1.0',engine:'Blood/WASI'})
 if(!cmd||cmd==='help'||o.help){const help=blood();return json?output({help}):process.stdout.write(help)}
 check(!(o.yes&&o['dry-run']),'Choose --yes or --dry-run')
 if(cmd==='plan'){check(a&&b&&args.length<=3,'Expected PROFILE OPERATION [VALUE]');return output(plan({profile:a},b,c))}
 if(cmd==='simulate'||cmd==='optimize'){check(args.length===1,'Expected FILE');return simulation(a,o,cmd==='optimize')}
 if(cmd==='ports')return output(await operate({op:'ports'}))
 const d=profiles(cmd,args,o)
 if(d.devices)return output(d)
 const isStream=['ws','tcp','serial'].includes(d.link)
 const needs=['start','enqueue','info','delete','download','upload','send','print','bed','nozzle','fan','speed']
 if(d.profile==='ipp')needs.push('cancel')
 const count=cmd==='download'?2:needs.includes(cmd)?1:0
 check(args.length===count||(['listen','watch','wait'].includes(cmd)&&args.length===1),'Wrong argument count for '+cmd)
 const value=['upload','print'].includes(cmd)?basename(a):a||''
 const run=(op,data='',file)=>operate({d,op,value:data,confirm:o.yes,preview:o['dry-run']},file)
 const special=['listen','shell','watch','wait','native'].includes(cmd)
 if(!special){
  const p=plan(d,cmd,value)
  if(o['dry-run'])return output({device:d.name,address:d.address,request:await run(cmd,value),file:['upload','print'].includes(cmd)?a:undefined})
  check(!p.confirm||o.yes,'No action taken. Preview with --dry-run or execute with --yes.')
 }else check(!o['dry-run'],'Use plan to preview individual operations')
 if(['listen','shell'].includes(cmd))check(isStream&&d.profile!=='jetdirect','Choose a text stream device')
 if(cmd==='wait')check(d.profile==='moonraker','wait requires Moonraker')
 if(cmd==='watch')plan(d,'status')
 const timeout=positive(o.timeout??(cmd==='native'?6:1),86400)
 const interval=positive(special&&a?a:cmd==='listen'?10:3,86400)
 if(isStream)await operate({d,op:'connect'})
 const flush=async()=>{const batch=await operate({d,op:'poll'});for(const frame of batch)output({frame})}
 if(cmd==='native'){
  const until=Date.now()+timeout*1000
  while(Date.now()<until){const frames=await operate({d,op:'poll'});if(frames.length)return output(JSON.parse(frames[0]));await sleep(25)}
  throw Error('Timed out waiting for Creality')
 }
 if(cmd==='listen'||cmd==='shell'){
  const until=Date.now()+interval*1000
  let done=false,rl
  if(cmd==='shell'){
   rl=createInterface({input:process.stdin,terminal:false})
   rl.on('line',s=>{if(s==='.exit')rl.close();else if(s)run('send',s).then(output).catch(e=>output({error:e.message}))})
   rl.on('close',()=>{done=true})
  }
  try{while(cmd==='shell'?!done:Date.now()<until){await flush();await sleep(75)}}finally{rl?.close()}
  return
 }
 if(cmd==='watch'||cmd==='wait'){
  for(;;){
   const state=await run('status')
   if(cmd==='wait'){if(!['printing','paused'].includes(state.status.print_stats.state))return output(state)}
   else if(!isStream)output(state)
   await sleep(interval*1000);if(isStream)await flush()
  }
 }
 const file=['print','upload'].includes(cmd)?await openAsBlob(a):cmd==='download'?b:undefined
 const result=await run(cmd,value,file)
 output(result)
 if(isStream&&d.profile!=='jetdirect'){await sleep(timeout*1000);await flush()}
}
try{await main()}catch(e){console.error(json?JSON.stringify({error:e.message}):'dsl: '+e.message);process.exitCode=1}finally{close()}

