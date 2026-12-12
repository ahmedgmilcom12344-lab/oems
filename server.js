'use strict';
// OEMS server: zero dependencies. Run with: node server.js
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=+process.env.PORT||3000,DIR=process.env.DATA_DIR||path.join(__dirname,'data'),FILE=path.join(DIR,'db.json');
fs.mkdirSync(DIR,{recursive:true});
let db={cfg:{code:process.env.TEACHER_CODE||'TEACH-2026'},users:[],exams:[],results:[],sess:{},tokens:{},nextId:1};
try{Object.assign(db,JSON.parse(fs.readFileSync(FILE,'utf8')))}catch(e){}
let tm=null;const save=()=>{clearTimeout(tm);tm=setTimeout(()=>{try{fs.writeFileSync(FILE+'.tmp',JSON.stringify(db));fs.renameSync(FILE+'.tmp',FILE)}catch(e){console.error(e)}},300)};
const hash=(p,s=crypto.randomBytes(16).toString('hex'))=>s+':'+crypto.scryptSync(p,s,32).toString('hex');
const check=(p,h)=>{const [s,x]=String(h).split(':'),y=crypto.scryptSync(p,s,32).toString('hex');return x&&x.length===y.length&&crypto.timingSafeEqual(Buffer.from(x),Buffer.from(y))};
const AE=(process.env.ADMIN_EMAIL||'admin@oems.edu').toLowerCase(),AP=process.env.ADMIN_PASSWORD||'ahmed12344As1';
let ad=db.users.find(u=>u.id==='admin');if(!ad){ad={id:'admin',role:'admin',name:'Main Administrator'};db.users.push(ad)}ad.email=AE;ad.pw=hash(AP);
if(!db.exams.length){const mk=(t,m,qs)=>({id:db.nextId++,by:'admin',stage:2,sec:'AB',title:t,mins:m,qs});
db.exams.push(mk('Software Engineering Basics',10,[{type:'mcq',q:'Which model delivers working versions in several releases?',o:['Waterfall','Incremental','Big bang','Spiral only'],a:1},{type:'tf',q:'"The system shall encrypt passwords" is a non-functional requirement.',o:['True','False'],a:0},{type:'mcq',q:'A test that checks one module alone is a...',o:['Unit test','Acceptance test','Load test','Beta test'],a:0},{type:'tf',q:'Students create exams in OEMS.',o:['True','False'],a:1}]));
db.exams.push(mk('Demo: 20-second auto-submit',1/3,[{type:'mcq',q:'What happens when the timer reaches zero?',o:['Nothing','Answers are submitted automatically','The exam restarts','The account is deleted'],a:1},{type:'tf',q:'Unanswered questions score zero.',o:['True','False'],a:0}]))}
save();
const L=['','First','Second','Third','Fourth'],EM=/^[^@\s]+@[^@\s]+\.[^@\s]+$/,IMG=/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+\/=]+$/;
const info=u=>'Stage '+L[u.stage]+' · '+u.sec,elig=(e,u)=>e.stage===u.stage&&(e.sec==='AB'||e.sec===u.sec);
const pub=u=>({id:u.id,role:u.role,name:u.name,email:u.email,stage:u.stage,sec:u.sec});
const E=(c,m)=>{throw {c,m}},send=(res,c,o)=>{res.writeHead(c,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(o))};
const hits={},limited=ip=>{const n=Date.now(),a=hits[ip]=(hits[ip]||[]).filter(t=>n-t<6e5);a.push(n);return a.length>40};
const mkTok=u=>{const t=crypto.randomBytes(24).toString('hex');db.tokens[t]={uid:u.id,exp:Date.now()+12*36e5};save();return t};
const auth=req=>{const t=(req.headers.authorization||'').replace('Bearer ','');const k=db.tokens[t];if(!k||k.exp<Date.now())return null;return db.users.find(u=>u.id===k.uid)||null};
function grade(s,auto){if(s.state==='Submitted')return;const e=db.exams.find(x=>x.id===s.exam);if(!e)return;let sc=0;e.qs.forEach((q,i)=>{if(s.ans[i]===q.a)sc++});
const n=Object.keys(s.ans).filter(i=>+i<e.qs.length).length;s.result={sc,total:e.qs.length,wrong:n-sc,blank:e.qs.length-n,auto:!!auto};s.state='Submitted';
db.results.push({exam:s.exam,title:e.title,uid:s.uid,name:s.name,info:s.info,...s.result,at:new Date().toISOString()});save()}
function sweep(){const n=Date.now();for(const s of Object.values(db.sess))if(s.state==='In progress'&&!s.banned&&n>=s.end)grade(s,true);
for(const [t,k] of Object.entries(db.tokens))if(k.exp<n)delete db.tokens[t]}
setInterval(sweep,5000);
const st=s=>({warns:s.warns,banned:s.banned,state:s.state,leaves:s.leaves,reasons:s.reasons.slice(-3),end:s.end,now:Date.now()});
function vq(qs){if(!Array.isArray(qs)||!qs.length||qs.length>100)E(400,'Add between 1 and 100 questions.');
return qs.map(q=>{const t=q.type==='tf'?'tf':'mcq',o=t==='tf'?['True','False']:(Array.isArray(q.o)?q.o.map(x=>String(x).trim().slice(0,300)):[]);
if(t==='mcq'&&(o.length!==4||o.some(x=>!x)))E(400,'Every multiple-choice question needs 4 options.');
const a=+q.a;if(!Number.isInteger(a)||a<0||a>=o.length)E(400,'Invalid correct answer.');
const text=String(q.q||'').trim().slice(0,1000);if(!text&&!q.img)E(400,'A question needs text or an image.');
if(q.img&&!IMG.test(q.img))E(400,'Invalid image.');return {type:t,q:text||'Look at the image and answer.',img:q.img||null,o,a}})}
const owns=(u,e)=>u.role==='admin'||e.by===u.id;
const types={'.html':'text/html; charset=utf-8'};
const server=http.createServer(async(req,res)=>{
res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');
res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; script-src 'self' 'unsafe-inline'");
try{const url=new URL(req.url,'http://x'),p=url.pathname,m=req.method,ip=req.socket.remoteAddress||'';
if(!p.startsWith('/api/')){if(p==='/'||p==='/index.html'){res.writeHead(200,{'Content-Type':types['.html'],'Cache-Control':'no-cache'});return res.end(fs.readFileSync(path.join(__dirname,'public','index.html')))}res.writeHead(404);return res.end('Not found')}
sweep();let b={};if(m==='POST'||m==='PUT'){let n=0;const c=[];await new Promise((ok,no)=>{req.on('data',d=>{n+=d.length;if(n>12e6){no({c:413,m:'Request too large.'});req.destroy()}else c.push(d)});req.on('end',ok);req.on('error',no)});try{b=c.length?JSON.parse(Buffer.concat(c)):{}}catch(e){E(400,'Bad request.')}}
if(m==='POST'&&p==='/api/student/login'){if(limited(ip))E(429,'Too many attempts. Try again later.');
const name=String(b.name||'').trim().replace(/\s+/g,' '),email=String(b.email||'').trim().toLowerCase(),stage=+b.stage,sec=b.sec;
if(name.length>80||name.split(' ').length<3||name.split(' ').some(w=>w.length<2))E(400,'Enter your full three-part name.');
if(!EM.test(email)||email.length>120)E(400,'Enter a valid email address.');if(![1,2,3,4].includes(stage)||!['A','B'].includes(sec))E(400,'Choose your stage and section.');
let s=db.users.find(x=>x.email===email);
if(s){if(s.role!=='student')E(403,'This email belongs to another entrance.');if(s.name.toLowerCase()!==name.toLowerCase())E(403,'This email is registered with a different name.');if(s.stage!==stage||s.sec!==sec)E(403,'Stage or section does not match your registration. Contact the administrator.')}
else{s={id:'u'+crypto.randomBytes(6).toString('hex'),role:'student',name,email,stage,sec};db.users.push(s)}
return send(res,200,{token:mkTok(s),user:pub(s)})}
if(m==='POST'&&p==='/api/teacher/register'){if(limited(ip))E(429,'Too many attempts. Try again later.');
const name=String(b.name||'').trim().slice(0,80),email=String(b.email||'').trim().toLowerCase(),pw=String(b.password||'');
if(name.length<3)E(400,'Enter your full name.');if(!EM.test(email))E(400,'Enter a valid email address.');if(pw.length<8)E(400,'Password must be at least 8 characters.');
if(b.code!==db.cfg.code)E(403,'Invalid instructor code. Ask the administrator.');if(db.users.some(x=>x.email===email))E(409,'This email is already registered.');
const u={id:'u'+crypto.randomBytes(6).toString('hex'),role:'teacher',name,email,pw:hash(pw)};db.users.push(u);save();return send(res,200,{token:mkTok(u),user:pub(u)})}
if(m==='POST'&&p==='/api/login'){if(limited(ip))E(429,'Too many attempts. Try again later.');
const email=String(b.email||'').trim().toLowerCase(),u=db.users.find(x=>x.email===email&&x.pw&&check(String(b.password||''),x.pw));
if(!u||u.role!==b.role)E(401,'Wrong email or password, or wrong entrance.');if(u.role==='teacher'&&b.code!==db.cfg.code)E(403,'Invalid instructor code.');
return send(res,200,{token:mkTok(u),user:pub(u)})}
const me=auth(req);if(!me)E(401,'Please log in.');const staff=me.role!=='student';
if(m==='GET'&&p==='/api/me')return send(res,200,pub(me));
if(m==='GET'&&p==='/api/exams'){if(staff)E(403,'Not allowed.');return send(res,200,db.exams.filter(e=>elig(e,me)).map(e=>{const s=db.sess[e.id+'|'+me.id];return {id:e.id,title:e.title,mins:e.mins,n:e.qs.length,stage:e.stage,sec:e.sec,status:!s?'new':s.banned?'removed':s.state==='Submitted'?'done':'progress'}}))}
let mm=p.match(/^\/api\/exams\/(\d+)\/(start|answer|status|leave|submit)$/);
if(mm){if(staff)E(403,'Not allowed.');const id=+mm[1],e=db.exams.find(x=>x.id===id);if(!e||!elig(e,me))E(404,'Exam not found.');const k=id+'|'+me.id;let s=db.sess[k];
if(mm[2]==='start'&&m==='POST'){if(s&&s.state==='Submitted')E(409,'You already completed this exam.');if(s&&s.banned)E(403,'You were removed from this exam.');
if(!s){s=db.sess[k]={exam:id,uid:me.id,name:me.name,info:info(me),start:Date.now(),end:Date.now()+Math.round(e.mins*60000),ans:{},state:'In progress',warns:0,leaves:0,banned:false,reasons:[]};save()}
return send(res,200,{title:e.title,qs:e.qs.map(q=>({type:q.type,q:q.q,img:q.img,o:q.o})),ans:s.ans,...st(s)})}
if(!s)E(404,'Exam not started.');
if(mm[2]==='status'&&m==='GET')return send(res,200,st(s));
if(mm[2]==='answer'&&m==='POST'){if(s.state!=='In progress'||s.banned)E(409,'Exam is closed.');const i=+b.i,a=+b.a;if(Number.isInteger(i)&&i>=0&&i<e.qs.length&&Number.isInteger(a)&&a>=0&&a<e.qs[i].o.length){s.ans[i]=a;save()}return send(res,200,{ok:true})}
if(mm[2]==='leave'&&m==='POST'){if(s.state==='In progress'&&!s.banned){s.leaves++;if(s.leaves>=4&&(s.leaves-4)%3===0){s.warns++;s.reasons.push('Left the exam page '+s.leaves+' times (automatic warning)')}save()}return send(res,200,st(s))}
if(mm[2]==='submit'&&m==='POST'){if(s.banned)E(403,'You were removed from this exam.');grade(s,false);return send(res,200,{title:e.title,...s.result})}}
if(m==='GET'&&p==='/api/results'){const rs=me.role==='student'?db.results.filter(r=>r.uid===me.id):db.results.filter(r=>{const e=db.exams.find(x=>x.id===r.exam);return e&&owns(me,e)});return send(res,200,rs.slice().reverse())}
if(!staff)E(403,'Not allowed.');
if(m==='GET'&&p==='/api/exams/mine')return send(res,200,db.exams.filter(e=>owns(me,e)).map(e=>({id:e.id,title:e.title,mins:e.mins,n:e.qs.length,stage:e.stage,sec:e.sec})));
if(m==='POST'&&p==='/api/exams'){const t=String(b.title||'').trim().slice(0,150),mins=+b.mins,stage=+b.stage;if(!t||!(mins>0&&mins<=600))E(400,'Enter a title and a duration between 0.1 and 600 minutes.');if(![1,2,3,4].includes(stage)||!['A','B','AB'].includes(b.sec))E(400,'Choose stage and section.');
const e={id:db.nextId++,by:me.id,stage,sec:b.sec,title:t,mins,qs:vq(b.qs)};db.exams.push(e);save();return send(res,200,{id:e.id})}
mm=p.match(/^\/api\/exams\/(\d+)$/);if(m==='DELETE'&&mm){const e=db.exams.find(x=>x.id===+mm[1]);if(!e||!owns(me,e))E(404,'Exam not found.');db.exams=db.exams.filter(x=>x!==e);save();return send(res,200,{ok:true})}
if(m==='GET'&&p==='/api/proctor')return send(res,200,Object.entries(db.sess).filter(([k,s])=>{const e=db.exams.find(x=>x.id===s.exam);return e&&owns(me,e)}).map(([k,s])=>({key:k,name:s.name,info:s.info,title:db.exams.find(x=>x.id===s.exam).title,state:s.banned?'Removed':s.state,warns:s.warns,leaves:s.leaves,banned:s.banned,reasons:s.reasons.slice(-2)})));
mm=p.match(/^\/api\/proctor\/(warn|expel|reinstate)$/);if(m==='POST'&&mm){const s=db.sess[b.key],e=s&&db.exams.find(x=>x.id===s.exam);if(!e||!owns(me,e))E(404,'Session not found.');
if(mm[1]==='warn'&&s.state==='In progress'){s.warns++;s.reasons.push('Warning from '+me.name)}if(mm[1]==='expel'&&s.state==='In progress'){s.banned=true;s.reasons.push('Removed by '+me.name)}if(mm[1]==='reinstate'){s.banned=false}save();return send(res,200,{ok:true})}
if(me.role!=='admin')E(403,'Administrator only.');
if(m==='GET'&&p==='/api/users')return send(res,200,{code:db.cfg.code,users:db.users.map(pub)});
mm=p.match(/^\/api\/users\/([\w-]+)$/);if(m==='DELETE'&&mm){const u=db.users.find(x=>x.id===mm[1]);if(!u||u.id===me.id)E(400,'Cannot delete this account.');db.users=db.users.filter(x=>x!==u);for(const [t,k] of Object.entries(db.tokens))if(k.uid===u.id)delete db.tokens[t];save();return send(res,200,{ok:true})}
if(m==='PUT'&&p==='/api/code'){const c=String(b.code||'').trim();if(c.length<4||c.length>40)E(400,'Code must be 4 to 40 characters.');db.cfg.code=c;save();return send(res,200,{ok:true})}
E(404,'Not found.')}catch(e){if(e&&e.c)return send(res,e.c,{error:e.m});console.error(e);send(res,500,{error:'Server error.'})}});
server.listen(PORT,()=>console.log('OEMS running on port '+PORT));
