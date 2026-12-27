const fs=require('fs'),assert=require('node:assert/strict')
function get(file){
 const window={}
 const script=fs.readFileSync(file,'utf8').split('<script>')[1].split('</script>')[0]
 eval(script.split('// ---- input.js')[0])
 const D=window.DR;let res=[]
 for(const {id} of D.CATALOG)for(let n=4;n<=10;n++)for(const part of [{},{intake:2,plugs:2,pistons:2,crank:2,head:2,twin:2}]){
 const r=D.testRun(id,part,'career',n);assert(r);res.push(r)}
 return res
}
const before=get(process.argv[2]),after=get(process.argv[3])
assert.deepStrictEqual(before,after);console.log('300m',after.length,'identical results')
