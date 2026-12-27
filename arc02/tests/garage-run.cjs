const fs=require('node:fs'),assert=require('node:assert/strict')
global.window=globalThis
const script=fs.readFileSync(process.argv[2],'utf8').split('<script>')[1].split('</script>')[0]
new Function(script)
eval(script.split('// ---- input.js')[0])
eval(script.split('// ---- garage.js ----')[1].split('// ---- career-ui.js ----')[0])
const full=Object.fromEntries(DR.PARTS.filter(p=>!p.kit||p.id==='twin').map(p=>[p.id,2]))
function bench(id,inst=full,n=6){
 const {cfg,tune}=DR.buildConfig(id,inst,'free',n),w=new DR.World(cfg),shots=[],classes=new Set()
 const a={use(){},hush(){},update(w,ev){shots.push(...ev.filter(e=>e.type==='afterfire'))}}
 const g=Object.assign(Object.create(DR.Garage.prototype),{eid:id,bench:{cfg,world:w},app:{audio:a},career:{compose(){return{cfg,tune}}},rev:{want:0,down:false,on:false,thr:0},pedal:{classList:{toggle(){},remove(){}}},pedalLabel:{},el:{classList:{contains:k=>classes.has(k),add:k=>classes.add(k),remove:k=>classes.delete(k)}},installed:()=>inst,_tach(){},_gauge(){},layout(){}})
 return {cfg,w,g,shots,classes}
}
module.exports=bench
if(require.main===module){
 console.log('Bank',DR.BANK_DATA.sampleRate,full)
 assert.equal(DR.BANK_DATA.overrun.length,5)
 assert(!DR.Garage.prototype.finishShow)
 let runs=0
 for(const {id} of DR.CATALOG)for(const inst of [{},full])for(const fps of [24,30,60,90,120])for(let n=4;n<=10;n++){
 const {g,cfg,w,shots,classes}=bench(id,inst,n)
 const p=w.car.pt,frac=()=>(p.rpm-cfg.idleRpm)/(cfg.limiterRpm-cfg.idleRpm)
 const tick=t=>{for(let i=0;i<Math.round(fps*t)&&g.rev.on;i++){const {bang}=g._run(1/fps);assert(Number.isFinite(p.rpm));if(bang)assert(shots.includes(bang))}}
 g.gas(1);g.rev.want=.42;tick(3);assert(Math.abs(frac()-.42)<.04,[id,fps,frac()])
 g.gas(0);tick(1);assert(!classes.has('rev'));assert(g.rev.on);assert.equal(shots.length,0)
 const before=p.rpm;g.gas(1);assert.equal(before,p.rpm);tick(2.8);assert(frac()>.78)
 g.gas(0);tick(.6);const lift=shots.filter(e=>!e.limit);assert(lift.length>=1&&lift.length<=3,[id,fps,lift.length])
 tick(6);assert(!g.rev.on);assert(Math.abs(p.rpm-cfg.idleRpm)<86);runs++
 }
 console.log(runs,'garage checks passed')
}
if(require.main===module){
 DR.Garage3DKit={}
 eval(script.split('// ---- garage-scene.js ----')[1].split('// ---- garage.js ----')[0])
 const color={setRGB(){},setHex(v){this.hex=v}},mat={emissive:color},xyz={set(...v){assert(v.every(Number.isFinite))}}
 const s=Object.assign(Object.create(DR.GarageScene.prototype),{time:0,run:{rpm:0,roll:0,heat:0},v:{name:'rear',near:0,hood:0},body:{rotation:{},position:{}},shake:0,car:{hood:{rotation:{}}},mHood:{rotation:{}},bay:{},M:{iron:mat,titan:mat,ghost:{},lamp:{},tail:{}},wave:{},_install(){},nSpark:0,fire:{position:{},color},flames:[-.5,.5].flatMap(z=>[0,1,2,3].map(i=>({userData:{z,i},material:{color:{...color}},position:xyz,scale:xyz}))),puffs:[],puffT:0,_camera(){},r:{render(){}}})
 const {g}=bench('i16');g.gas(1)
 let pops=0
 for(let i=0;i<240;i++){
 if(i===90)g.gas(0)
 const {run,bang}=g._run(1/60)
 s.frame(1/60,run,bang)
 if(bang){pops++;assert(s.fire.intensity>0);assert(s.flames.some(q=>q.visible));for(const q of s.flames)assert.equal(q.visible,!!(q.userData.z>0?bang.right:bang.left))}
 }
 assert(pops>0);assert(!s.flames.some(q=>q.visible));assert.equal(s.fire.intensity,0)
 console.log('Flame visibility, side and decay OK (without WebGL)')
}
