import {readFileSync} from 'node:fs'
const module=new WebAssembly.Module(readFileSync(new URL('./dsl.wasm',import.meta.url)))
export function blood(...args){
 const input=Buffer.from(args.join('\n')),out=[],errors=[]
 let pos=0
 function transfer(read,fd,p,n,count){
  const mem=Buffer.from(instance.exports.memory.buffer)
  let total=0
  for(let j=0;j<n;j++,p+=8){
   const start=mem.readUInt32LE(p),size=mem.readUInt32LE(p+4)
   if(read){const len=input.copy(mem,start,pos,Math.min(input.length,pos+size));pos+=len;total+=len}
   else{(fd===1?out:errors).push(Buffer.from(mem.subarray(start,start+size)));total+=size}
  }
  mem.writeUInt32LE(total,count);return 0
 }
 const done=Symbol()
 const instance=new WebAssembly.Instance(module,{wasi_snapshot_preview1:{
  fd_read:(...a)=>transfer(true,...a),fd_write:(...a)=>transfer(false,...a),
  proc_exit:code=>{if(code)throw Error(Buffer.concat(errors).toString()||'Blood exited '+code);throw done}
 }})
 try{instance.exports._start()}catch(e){if(e!==done)throw e}
 return Buffer.concat(out).toString()
}
