import test from 'node:test'
import assert from 'node:assert/strict'
import {blood} from './blood.mjs'
import {plan,operate,close} from './bridge.mjs'
import {device} from './profiles.mjs'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import http from 'node:http'
import net from 'node:net'
import {once} from 'node:events'
import {decode} from './ipp.mjs'
const defaults={speed:200,flow:12,accel:3000,filament:1.75,density:1.24,width:250,depth:250,height:250,factor:1.25}
const sim=(src,opts={})=>JSON.parse(blood(JSON.stringify({...defaults,...opts}),src))
function near(a,b){assert.ok(Math.abs(a-b)<1e-6,[a,b].join(' != '))}
test('linear motion and triangular profiles',()=>{
 near(sim('G1 X100 F600',{accel:10}).stop_each_move_s,11)
 near(sim('G1X1F6000',{accel:4}).stop_each_move_s,1)
})
test('independent kinematic oracle for 250 segments',()=>{
 for(let k=1;k<=250;k++){
  const v=k%90+1,a=k*3,d=k%13+1
  const r=sim('G1 X'+d+' F'+v*60,{accel:a})
  const top=Math.min(v,Math.sqrt(a*d)),cruise=d-top*top/a
  near(r.stop_each_move_s,2*top/a+cruise/top)
  assert.ok(r.fastest_stop_each_move_s<=r.stop_each_move_s+1e-9)
 }
})
test('full circle and helical quarter arc',()=>{
 near(sim('G2 I1 J0 F600').distance_mm,2*Math.PI)
 near(sim('G3 X1 Y1 I0 J1 Z1 F600').distance_mm,Math.hypot(Math.PI/2,1))
 assert.equal(sim('G2 X1 R2 F60').unsupported_arcs,1)
})
test('mixed coordinate modes and unit changes',()=>{
 const r=sim(';header\r\nG90\nG1 X3 Y4 F600\nG91\nG1X-3Y-4\nG20\nG1 X1')
 near(r.distance_mm,35.4);near(r.x,25.4)
})
test('relative extrusion and retraction recovery',()=>{
 const r=sim('M83\nG1 X1 E1 F60\nG1 E-1\nG1 E1\nG1 X2 E1')
 near(r.deposited_mm3,Math.PI*1.75**2/2)
})
test('flow cap and independent acceleration cap',()=>{
 const r=sim('G1 X10 E100 F6000',{flow:5})
 assert.equal(r.flow_limited,1)
 near(r.motion_floor_s,r.deposited_mm3/5)
 near(sim('SET_VELOCITY_LIMIT ACCEL=4\nG1 X1 F6000').stop_each_move_s,1)
})
test('bounds, malformed input, comments',()=>{
 const r=sim('; hi\nG1 Xbad\nG1 X-4 F60\nG1 X999 ; note')
 assert.equal(r.malformed,1);assert.equal(r.bounds_violations,2);assert.equal(r.first_violation_line,3)
})
for(const profile of ['moonraker','octoprint','marlin','grbl','websocket','raw']){
 test(profile+' writes require confirmation',()=>{
  assert.equal(plan({profile},'send','M105').confirm,true)
  assert.throws(()=>plan({profile},'send','a\nb'))
 })
}
test('profile validation and transport assignment',()=>{
 assert.equal(device('x','marlin','/dev/ttyUSB0').link,'serial')
 assert.equal(device('x','raw','COM7').link,'serial')
 assert.equal(device('x','moonraker','http://localhost').link,'http')
 assert.throws(()=>device('x','ipp','http://localhost'))
 assert.throws(()=>device('x','moonraker','http://user:secret@localhost'))
})
test('IPP protocol, query and document submission to a loopback spooler',async()=>{
 const seen=[]
 const server=http.createServer(async(req,res)=>{
  const chunks=[];for await(const chunk of req)chunks.push(chunk)
  const b=Buffer.concat(chunks);seen.push(b)
  const h=Buffer.from(b.subarray(0,8));h.writeUInt16BE(0,2)
  res.end(Buffer.concat([h,Buffer.from([4,35,0,13]),Buffer.from('printer-state'),Buffer.from([0,4,0,0,0,3,3])]))
 })
 server.listen(0,'127.0.0.1');await once(server,'listening')
 try{
  const d=device('p','ipp','ipp://127.0.0.1:'+server.address().port+'/ipp/print')
  const r=await operate({d,op:'status'})
  assert.equal(r.groups[0]['printer-state'],3)
  assert.equal(seen[0].readUInt16BE(2),11)
  await assert.rejects(operate({d,op:'print',value:'a.pdf'}))
  await operate({d,op:'print',value:'a.pdf',confirm:true},new Blob(['%PDF-mock']))
  assert.equal(seen[1].readUInt16BE(2),2)
  assert.ok(seen[1].toString().endsWith('%PDF-mock'))
  assert.throws(()=>decode(Buffer.alloc(2),0))
 }finally{server.close()}
})
test('raw JetDirect forwards printer-ready bytes',async()=>{
 const chunks=[]
 const server=net.createServer(s=>s.on('data',b=>chunks.push(b)))
 server.listen(0,'127.0.0.1');await once(server,'listening')
 const d={profile:'jetdirect',address:'127.0.0.1:'+server.address().port,link:'tcp'}
 try{
  await operate({d,op:'connect'})
  await operate({d,op:'print',value:'p.pcl',confirm:true},new Blob(['SAMPLE']))
 }finally{close();await new Promise(ok=>server.close(ok))}
 assert.equal(Buffer.concat(chunks).toString(),'SAMPLE')
})
test('isolated CLI config, no-network previews, simulation and failures',()=>{
 const dir=mkdtempSync(join(tmpdir(),'dsl-test-'))
 const cli=(...args)=>spawnSync(process.execPath,['dsl.mjs','--json',...args],{env:{...process.env,DSL_HOME:dir},encoding:'utf8'})
 try{
  assert.equal(cli('add','test','moonraker','http://127.0.0.1:1').status,0)
  assert.equal(JSON.parse(cli('list').stdout).active,'test')
  assert.equal(cli('start','a.gcode').status,1)
  assert.equal(cli('start','a.gcode','--yes','--dry-run').status,1)
  assert.equal(cli('delete','../other','--dry-run').status,1)
  assert.equal(cli('nozzle','500','--dry-run').status,1)
  assert.equal(cli('start','a.gcode','--dry-run').status,0)
  const f=join(dir,'a.gcode');writeFileSync(f,'G1 X10 F600')
  assert.equal(JSON.parse(cli('optimize',f).stdout).comparison.sweep.length,9)
  assert.equal(cli('remove','test','--yes').status,0)
  assert.equal(cli('status').status,1)
 }finally{rmSync(dir,{recursive:true,force:true})}
})
