import {operate,close,plan} from './bridge.mjs'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
const calls=[]
const server=http.createServer(async(req,res)=>{
 let data=''
 for await(const chunk of req)data+=chunk
 calls.push([req.method,req.url,data])
 res.end(JSON.stringify({result:req.url.startsWith('/server/files/list')?[]:'ok'}))
})
const serve=async s=>{s.listen(0,'127.0.0.1');await once(s,'listening');return '127.0.0.1:'+s.address().port}
const d={link:'http',profile:'moonraker',address:'http://'+await serve(server)}
try{
 for(const op of ['start','send','cancel','pause','resume','stop','home','light-off','upload']){
  await assert.rejects(operate({d,op,value:'test.gcode'}),/Confirmation/)
  assert.equal((await operate({d,op,value:'test.gcode',preview:true})).confirm,true)
 }
 assert.equal(calls.length,0)
 await operate({d,op:'start',value:'A B.gcode',confirm:true})
 assert.deepEqual(calls.pop(),['POST','/printer/print/start','{"filename":"A B.gcode"}'])
 await operate({d,op:'upload',value:'A.gcode',confirm:true},new Blob([';mock']))
 assert.match(calls.pop()[2],/filename="A.gcode"/)
 await operate({d:{...d,profile:'octoprint'},op:'resume',confirm:true})
 assert.deepEqual(calls.pop(),['POST','/api/job','{"command":"pause","action":"resume"}'])
 assert.equal(plan({profile:'marlin'},'status').body,'M105\n')
 assert.equal(plan({profile:'websocket'},'send','{"a":1}').body,'{"a":1}')
}finally{server.close()}
const tcp=net.createServer(socket=>socket.on('data',data=>socket.write('echo '+data)))
const grbl={address:await serve(tcp),link:'tcp',profile:'grbl'}
try{
 await operate({d:grbl,op:'connect'})
 await operate({d:grbl,op:'status'})
 let result=[]
 for(let i=0;i<20&&!result.length;i++){await sleep(20);result=await operate({d:grbl,op:'poll'})}
 assert.deepEqual(result,['echo ?'])
 await assert.rejects(operate({d:grbl,op:'send',value:'M3'}),/Confirmation/)
}finally{close();tcp.close()}
console.log('Dunstan Link integration tests passed')

